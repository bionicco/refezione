import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const maxBuild = 2_100_000_000;
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function read(path) {
  const url = new URL(path, root);
  return { path, url, original: readFileSync(url, 'utf8') };
}

function jsonContent(file, value) {
  const content = `${JSON.stringify(value, null, 2)}\n`;
  return file.original.includes('\r\n') ? content.replaceAll('\n', '\r\n') : content;
}

function versionParts(version) {
  if (typeof version !== 'string' || !versionPattern.test(version)) {
    throw new Error('La versione deve essere nel formato x.y.z, senza zeri iniziali.');
  }
  return version.split('.').map(part => BigInt(part));
}

function validateRelease({ version, build }) {
  versionParts(version);
  if (!Number.isInteger(build) || build < 1 || build > maxBuild) {
    throw new Error(`Il numero di build deve essere un intero tra 1 e ${maxBuild}.`);
  }
}

function nextRelease(current, version, buildArgument) {
  const previous = versionParts(current.version);
  const next = versionParts(version);
  const firstDifference = next.findIndex((part, index) => part !== previous[index]);
  if (firstDifference !== -1 && next[firstDifference] < previous[firstDifference]) {
    throw new Error(`La versione non può precedere ${current.version}.`);
  }
  if (firstDifference === -1 && buildArgument === undefined) {
    throw new Error('Per sostituire una build della stessa versione specifica il nuovo numero di build.');
  }
  if (buildArgument !== undefined && !/^[1-9]\d*$/.test(buildArgument)) {
    throw new Error('Il numero di build deve essere un intero positivo.');
  }
  const build = buildArgument === undefined ? current.build + 1 : Number(buildArgument);
  validateRelease({ version, build });
  if (build <= current.build) {
    throw new Error(`Il numero di build deve essere maggiore di ${current.build}.`);
  }
  return { version, build };
}

function xcodeContent(content, release) {
  const targets = [
    ['504EC3171FED79650016851F', 'Debug'],
    ['504EC3181FED79650016851F', 'Release'],
  ];
  const settings = [
    ['CURRENT_PROJECT_VERSION', release.build],
    ['MARKETING_VERSION', release.version],
  ];
  for (const [setting] of settings) {
    const assignments = new RegExp(`^\\s*${setting}(?:\\[[^\\r\\n]+\\])*\\s*=`, 'gm');
    if ([...content.matchAll(assignments)].length !== targets.length) {
      throw new Error(`Configurazione iOS inattesa per ${setting}.`);
    }
  }
  for (const [id, name] of targets) {
    const block = new RegExp(`^\\t\\t${id} /\\* ${name} \\*/ = \\{[\\s\\S]*?^\\t\\t\\};`, 'gm');
    if ([...content.matchAll(block)].length !== 1) {
      throw new Error(`Configurazione iOS ${name} mancante o duplicata.`);
    }
    content = content.replace(block, configuration => {
      for (const [setting, value] of settings) {
        const line = new RegExp(`^(\\t{4}${setting} = )[0-9]+(?:\\.[0-9]+){0,2}(;)$`, 'gm');
        if ([...configuration.matchAll(line)].length !== 1) {
          throw new Error(`Configurazione iOS ${name}: formato inatteso per ${setting}.`);
        }
        configuration = configuration.replace(line, (_, prefix, suffix) => `${prefix}${value}${suffix}`);
      }
      return configuration;
    });
  }
  return content;
}

function mirrors(release) {
  const manifest = read('package.json');
  const lock = read('package-lock.json');
  const project = read('ios/App/App.xcodeproj/project.pbxproj');
  const npmPackage = JSON.parse(manifest.original);
  const npmLock = JSON.parse(lock.original);
  const lockedPackage = npmLock.packages?.[''];

  if (!npmPackage.name || npmLock.name !== npmPackage.name || lockedPackage?.name !== npmPackage.name) {
    throw new Error('Struttura inattesa in package.json o package-lock.json.');
  }
  const packageMatches = npmPackage.version === release.version;
  const lockMatches = npmLock.version === release.version && lockedPackage.version === release.version;
  for (const entry of [npmPackage, npmLock, lockedPackage]) {
    versionParts(entry.version);
    entry.version = release.version;
  }

  return [
    { ...manifest, content: packageMatches ? manifest.original : jsonContent(manifest, npmPackage) },
    { ...lock, content: lockMatches ? lock.original : jsonContent(lock, npmLock) },
    { ...project, content: xcodeContent(project.original, release) },
  ];
}

try {
  const [command, ...args] = process.argv.slice(2);
  const prepare = command === 'prepare';
  if (prepare ? args.length < 1 || args.length > 2 : !['check', 'sync'].includes(command) || args.length) {
    throw new Error('Uso: release-version.mjs check | sync | prepare <x.y.z> [build]');
  }

  const canonical = read('release.json');
  const current = JSON.parse(canonical.original);
  validateRelease(current);
  const release = prepare ? nextRelease(current, ...args) : current;
  const changed = mirrors(release).filter(file => file.content !== file.original);
  if (command === 'check' && changed.length) {
    throw new Error(`Versione non allineata in ${changed.map(file => file.path).join(', ')}. Esegui npm run version:sync.`);
  }

  for (const file of changed) {
    writeFileSync(file.url, file.content);
  }
  if (prepare) {
    writeFileSync(canonical.url, jsonContent(canonical, release));
  }
  console.log(`Release ${release.version} (build ${release.build})`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
