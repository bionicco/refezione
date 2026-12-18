import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const xcodeProject = 'ios/App/App.xcodeproj/project.pbxproj';
const files = ['release.json', 'package.json', 'package-lock.json', xcodeProject];

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'refezione-release-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const script = 'scripts/release-version.mjs';
  for (const file of [...files, script]) {
    const target = join(directory, file);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(new URL(`../${file}`, import.meta.url), target);
  }
  return {
    read: file => readFileSync(join(directory, file), 'utf8'),
    write: (file, content) => writeFileSync(join(directory, file), content),
    execute: (...args) => spawnSync(process.execPath, [join(directory, script), ...args], { encoding: 'utf8' }),
  };
}

test('prepares a release and updates both lock versions and both Xcode configurations', t => {
  const { read, execute } = fixture(t);
  const original = JSON.parse(read('release.json'));
  const version = original.version.replace(/\d+$/, patch => String(BigInt(patch) + 1n));
  const build = original.build + 1;

  assert.equal(execute('check').status, 0);
  const result = execute('prepare', version);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(read('release.json')), { version, build });
  assert.equal(JSON.parse(read('package.json')).version, version);
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.version, version);
  assert.equal(lock.packages[''].version, version);
  const xcode = read(xcodeProject);
  assert.deepEqual(xcode.match(/MARKETING_VERSION = [^;]+;/g), Array(2).fill(`MARKETING_VERSION = ${version};`));
  assert.deepEqual(xcode.match(/CURRENT_PROJECT_VERSION = [^;]+;/g), Array(2).fill(`CURRENT_PROJECT_VERSION = ${build};`));
  assert.equal(execute('check').status, 0);
});

test('checks and repairs a stale lock, with idempotent sync', t => {
  const { read, write, execute } = fixture(t);
  const lock = JSON.parse(read('package-lock.json'));
  const reformattedLock = JSON.stringify(lock);
  write('package-lock.json', reformattedLock);
  assert.equal(execute('check').status, 0);
  assert.equal(execute('sync').status, 0);
  assert.equal(read('package-lock.json'), reformattedLock);

  lock.packages[''].version = '0.0.0';
  write('package-lock.json', JSON.stringify(lock));

  const stale = execute('check');
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /package-lock\.json/);
  assert.equal(execute('sync').status, 0);
  assert.equal(execute('check').status, 0);
  const synced = files.map(read);
  assert.equal(execute('sync').status, 0);
  assert.deepEqual(files.map(read), synced);
});

test('rejects invalid bumps and validates every mirror before changing any file', t => {
  const { read, write, execute } = fixture(t);
  const { version, build } = JSON.parse(read('release.json'));
  const next = version.replace(/\d+$/, patch => String(BigInt(patch) + 1n));
  const original = files.map(read);
  for (const args of [[version], ['1.2'], [next, String(build)], [next, '2100000001'], ['0.0.0', String(build + 1)]]) {
    assert.equal(execute('prepare', ...args).status, 1);
    assert.deepEqual(files.map(read), original);
  }

  write(xcodeProject, read(xcodeProject).replace(/MARKETING_VERSION = [^;]+;/, 'MARKETING_VERSION = $(OVERRIDE);'));
  const malformed = files.map(read);
  const result = execute('prepare', next, String(build + 5));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /MARKETING_VERSION/);
  assert.deepEqual(files.map(read), malformed);

  write(xcodeProject, original[3]);
  assert.equal(execute('prepare', next, String(build + 5)).status, 0);
  assert.deepEqual(JSON.parse(read('release.json')), { version: next, build: build + 5 });
});

test('prepares a replacement build only with a higher explicit build number', t => {
  const { read, execute } = fixture(t);
  const { version, build } = JSON.parse(read('release.json'));
  const original = files.map(read);
  assert.equal(execute('prepare', version, String(build)).status, 1);
  assert.deepEqual(files.map(read), original);

  assert.equal(execute('prepare', version, String(build + 1)).status, 0);
  assert.deepEqual(JSON.parse(read('release.json')), { version, build: build + 1 });
  assert.equal(read('package.json'), original[1]);
  assert.equal(read('package-lock.json'), original[2]);
  assert.equal(execute('check').status, 0);
});
