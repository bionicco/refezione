import { NotificationCoordinator, NotificationPorts } from './notification-coordinator';
import { NotificationPreferences, NotificationState } from './notification-state';

const topic1 = 'menu_v1_test_s1_h1230_d1';
const topic2 = 'menu_v1_test_s2_h1230_d1';

function preferences(ids = [1, 2]): NotificationPreferences {
  return {
    settings: { notifications: true, notificationsDay: 1, notificationsTimeHour: 12, notificationsTimeMinute: 30 },
    canteens: ids.map(id => ({
      name: `School ${id}`, notifications: true,
      canteen: { id, name: `School ${id}`, calendarId: 'calendar', description: '', city: '', province: '', separator: '', reference: { name: '' } }
    }))
  };
}

function harness(initial: NotificationState | null = null) {
  let saved = initial;
  let prefs = preferences();
  const calls: string[] = [];
  const fail = new Set<string>();
  const localRefresh = jasmine.createSpy('localRefresh').and.callFake(async () => { calls.push('refreshLocal'); });
  const ports: NotificationPorts = {
    environment: 'test', isNative: true,
    state: {
      load: async () => saved,
      save: async state => {
        calls.push(`save:${state.mode}:${state.phase || 'none'}`);
        if (fail.has(`save:${state.mode}:${state.phase || 'none'}`)) throw new Error('save failed');
        saved = structuredClone(state);
      }
    },
    readPreferences: async () => structuredClone(prefs),
    local: {
      refresh: localRefresh,
      prepareRestore: async () => { calls.push('prepareRestore'); if (fail.has('prepareRestore')) throw new Error('prepare failed'); return async () => { calls.push('restoreLocal'); }; },
      cancelPending: async () => { calls.push('cancelLocal'); if (fail.has('cancelLocal')) throw new Error('cancel failed'); },
      pause: () => { calls.push('pauseLocal'); },
      resume: () => { calls.push('resumeLocal'); }
    },
    push: {
      permissions: async () => { if (fail.has('permissionsThrow')) throw new Error('permissions unavailable'); return fail.has('permission') ? 'prompt' : 'granted'; },
      requestPermissions: async () => { calls.push('requestPermission'); return fail.has('permission') ? 'denied' : 'granted'; },
      getTokenKey: async () => { calls.push('getToken'); if (fail.has('getToken')) throw new Error('offline'); return 'installation-1'; },
      subscribe: async topic => { calls.push(`subscribe:${topic}`); if (fail.has(`subscribe:${topic}`)) throw new Error('subscribe failed'); },
      unsubscribe: async topic => { calls.push(`unsubscribe:${topic}`); if (fail.has(`unsubscribe:${topic}`)) throw new Error('unsubscribe failed'); }
    }
  };
  return { ports, calls, fail, localRefresh, get saved() { return saved; }, set prefs(value: NotificationPreferences) { prefs = value; } };
}

describe('NotificationCoordinator', () => {
  it('keeps local scheduling after defer and later preference changes', async () => {
    const h = harness();
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    expect(h.localRefresh).not.toHaveBeenCalled();
    await coordinator.deferPush();
    await coordinator.reconcile(preferences([1]));
    expect(h.saved?.mode).toBe('LOCAL');
    expect(h.saved?.promptSeen).toBeTrue();
    expect(h.calls).not.toContain('getToken');
    expect(h.localRefresh).toHaveBeenCalledTimes(1);
  });

  it('keeps LOCAL and exposes denied permission without obtaining a token', async () => {
    const h = harness();
    h.fail.add('permission');
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    await coordinator.activatePush();
    expect(h.saved?.mode).toBe('LOCAL');
    expect(h.saved?.consent).toBeTrue();
    expect(h.calls).not.toContain('getToken');
    expect(coordinator.error).toBeTruthy();
  });

  it('subscribes before cancelling local and persists PUSH only after cancellation', async () => {
    const h = harness();
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    await coordinator.activatePush();
    expect(h.calls.indexOf('cancelLocal')).toBeGreaterThan(h.calls.indexOf(`subscribe:${topic2}`));
    expect(h.calls.indexOf('prepareRestore')).toBeLessThan(h.calls.indexOf('cancelLocal'));
    expect(h.saved?.mode).toBe('PUSH');
    expect(h.saved?.confirmedTopics).toEqual([topic1, topic2]);
    expect(h.saved?.cleanupTopics).toEqual([]);
  });

  it('removes even a possibly subscribed topic before returning to LOCAL', async () => {
    const h = harness();
    h.fail.add(`subscribe:${topic2}`);
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    h.calls.length = 0;
    await expectAsync(coordinator.activatePush()).toBeRejected();
    expect(h.calls).toContain(`unsubscribe:${topic1}`);
    expect(h.calls).toContain(`unsubscribe:${topic2}`);
    expect(h.calls.indexOf('resumeLocal')).toBeGreaterThan(h.calls.indexOf(`unsubscribe:${topic2}`));
    expect(h.saved?.mode).toBe('LOCAL');
    expect(h.saved?.confirmedTopics).toEqual([]);
  });

  it('keeps uncertain cleanup suspended across a restart', async () => {
    const h = harness();
    h.fail.add(`subscribe:${topic2}`);
    h.fail.add(`unsubscribe:${topic2}`);
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    h.calls.length = 0;
    await expectAsync(coordinator.activatePush()).toBeRejected();
    expect(h.saved?.mode).toBe('MIGRATING');
    expect(h.saved?.phase).toBe('ROLLBACK');
    expect(h.calls).not.toContain('resumeLocal');
    h.fail.clear();
    await new NotificationCoordinator(h.ports).start();
    expect(h.saved?.mode).toBe('LOCAL');
    expect(h.calls.indexOf('resumeLocal')).toBeGreaterThan(h.calls.lastIndexOf(`unsubscribe:${topic2}`));
  });

  it('restores complete local plan after a partial cancellation failure', async () => {
    const h = harness();
    h.fail.add('cancelLocal');
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    h.calls.length = 0;
    await expectAsync(coordinator.activatePush()).toBeRejected();
    expect(h.calls).toContain('restoreLocal');
    expect(h.calls.indexOf('restoreLocal')).toBeLessThan(h.calls.indexOf('resumeLocal'));
    expect(h.saved?.mode).toBe('LOCAL');
  });

  it('does not begin cutover when a local restore plan cannot be prepared', async () => {
    const h = harness();
    h.fail.add('prepareRestore');
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    await expectAsync(coordinator.activatePush()).toBeRejected();
    expect(h.calls).not.toContain('cancelLocal');
    expect(h.saved?.mode).toBe('LOCAL');
  });

  it('does not cancel local alarms if preferences change while preparing restore', async () => {
    const h = harness();
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    h.ports.local.prepareRestore = async () => {
      void coordinator.reconcile(preferences([1]));
      return async () => undefined;
    };
    await expectAsync(coordinator.activatePush()).toBeRejected();
    expect(h.calls).not.toContain('cancelLocal');
    expect(h.saved?.mode).toBe('LOCAL');
  });

  it('restores local alarms when saving PUSH fails after native cancellation', async () => {
    const h = harness();
    h.fail.add('save:PUSH:none');
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    h.calls.length = 0;
    await expectAsync(coordinator.activatePush()).toBeRejected();
    expect(h.calls.indexOf('restoreLocal')).toBeGreaterThan(h.calls.indexOf('cancelLocal'));
    expect(h.calls.indexOf('resumeLocal')).toBeGreaterThan(h.calls.indexOf('restoreLocal'));
    expect(h.saved?.mode).toBe('LOCAL');
  });

  it('removes old PUSH topics before adding new ones after a preference change', async () => {
    const h = harness({ version: 1, mode: 'PUSH', promptSeen: true, consent: true, tokenKey: 'installation-1', confirmedTopics: [topic1], cleanupTopics: [] });
    h.prefs = preferences([1]);
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    h.calls.length = 0;
    await coordinator.reconcile(preferences([2]));
    expect(h.calls.indexOf(`unsubscribe:${topic1}`)).toBeLessThan(h.calls.indexOf(`subscribe:${topic2}`));
    expect(h.saved?.confirmedTopics).toEqual([topic2]);
    expect(h.saved?.mode).toBe('PUSH');
    expect(h.localRefresh).not.toHaveBeenCalled();
  });

  it('reapplies desired topics to a rotated token', async () => {
    const h = harness({ version: 1, mode: 'PUSH', promptSeen: true, consent: true, tokenKey: 'old-installation', confirmedTopics: [topic1], cleanupTopics: [] });
    const coordinator = new NotificationCoordinator(h.ports);
    await coordinator.start();
    expect(h.calls).toContain(`subscribe:${topic1}`);
    expect(h.saved?.tokenKey).toBe('installation-1');
    expect(h.saved?.confirmedTopics).toEqual([topic1, topic2]);
  });

  it('does not reactivate local alarms after a PUSH topic update fails', async () => {
    const h = harness({ version: 1, mode: 'PUSH', promptSeen: true, consent: true, tokenKey: 'installation-1', confirmedTopics: [topic1], cleanupTopics: [] });
    h.fail.add(`subscribe:${topic2}`);
    const coordinator = new NotificationCoordinator(h.ports);
    await expectAsync(coordinator.start()).toBeRejected();
    expect(h.saved?.mode).toBe('PUSH');
    expect(h.saved?.cleanupTopics).toEqual([topic2]);
    expect(h.calls).not.toContain('resumeLocal');
    expect(h.localRefresh).not.toHaveBeenCalled();
  });

  it('recovers interrupted subscription intent without implicit PUSH', async () => {
    const h = harness({ version: 1, mode: 'MIGRATING', promptSeen: true, consent: true, tokenKey: 'installation-1', confirmedTopics: [topic1], phase: 'SUBSCRIBING', cleanupTopics: [topic1, topic2] });
    await new NotificationCoordinator(h.ports).start();
    expect(h.calls).toContain(`unsubscribe:${topic1}`);
    expect(h.calls).toContain(`unsubscribe:${topic2}`);
    expect(h.calls).not.toContain('cancelLocal');
    expect(h.saved?.mode).toBe('LOCAL');
  });

  it('recovers interrupted cutover without reactivating local alarms', async () => {
    const h = harness({ version: 1, mode: 'MIGRATING', promptSeen: true, consent: true, tokenKey: 'installation-1', confirmedTopics: [topic1, topic2], phase: 'CANCELLING_LOCAL', cleanupTopics: [topic1, topic2] });
    await new NotificationCoordinator(h.ports).start();
    expect(h.calls.indexOf('prepareRestore')).toBeLessThan(h.calls.indexOf('cancelLocal'));
    expect(h.saved?.mode).toBe('PUSH');
    expect(h.calls).not.toContain('resumeLocal');
  });

  it('retries rollback on reconcile after permission verification and cleanup fail', async () => {
    const h = harness({ version: 1, mode: 'MIGRATING', promptSeen: true, consent: true, tokenKey: 'installation-1', confirmedTopics: [topic1, topic2], phase: 'CANCELLING_LOCAL', cleanupTopics: [topic1, topic2], restoreLocal: true });
    h.fail.add('permissionsThrow');
    h.fail.add(`unsubscribe:${topic2}`);
    const coordinator = new NotificationCoordinator(h.ports);
    await expectAsync(coordinator.start()).toBeRejected();
    expect(h.saved?.phase).toBe('ROLLBACK');
    expect(h.calls).not.toContain('resumeLocal');
    h.fail.clear();
    await coordinator.reconcile(preferences([1]));
    expect(h.saved?.mode).toBe('LOCAL');
    expect(h.calls.indexOf('resumeLocal')).toBeGreaterThan(h.calls.lastIndexOf(`unsubscribe:${topic2}`));
    expect(h.calls).toContain('restoreLocal');
  });

  it('retries MIGRATING cleanup on token event after token verification fails', async () => {
    const h = harness({ version: 1, mode: 'MIGRATING', promptSeen: true, consent: true, tokenKey: 'installation-1', confirmedTopics: [topic1, topic2], phase: 'CANCELLING_LOCAL', cleanupTopics: [topic1, topic2], restoreLocal: true });
    h.fail.add('getToken');
    h.fail.add(`unsubscribe:${topic2}`);
    const coordinator = new NotificationCoordinator(h.ports);
    await expectAsync(coordinator.start()).toBeRejected();
    expect(h.saved?.phase).toBe('ROLLBACK');
    h.fail.clear();
    await coordinator.onTokenChanged();
    expect(h.saved?.mode).toBe('LOCAL');
    expect(h.calls.indexOf('resumeLocal')).toBeGreaterThan(h.calls.lastIndexOf(`unsubscribe:${topic2}`));
  });

  it('preserves a concurrent preference update while start reads stale storage', async () => {
    const h = harness();
    let enterRead!: () => void;
    let finishRead!: (value: NotificationPreferences) => void;
    const readStarted = new Promise<void>(resolve => { enterRead = resolve; });
    h.ports.readPreferences = () => { enterRead(); return new Promise(resolve => { finishRead = resolve; }); };
    const coordinator = new NotificationCoordinator(h.ports);
    const starting = coordinator.start();
    await readStarted;
    const updating = coordinator.reconcile(preferences([2]));
    finishRead(preferences([1]));
    await Promise.all([starting, updating]);
    const refreshed = h.localRefresh.calls.mostRecent().args[0] as NotificationPreferences;
    expect(refreshed.canteens.map(c => c.canteen.id)).toEqual([2]);
  });

  it('preserves a concurrent preference update while state load is pending', async () => {
    const h = harness();
    h.prefs = preferences([1]);
    let enterLoad!: () => void;
    let finishLoad!: (value: NotificationState | null) => void;
    const loadStarted = new Promise<void>(resolve => { enterLoad = resolve; });
    h.ports.state.load = () => { enterLoad(); return new Promise(resolve => { finishLoad = resolve; }); };
    const coordinator = new NotificationCoordinator(h.ports);
    const starting = coordinator.start();
    await loadStarted;
    const updating = coordinator.reconcile(preferences([2]));
    finishLoad(null);
    await Promise.all([starting, updating]);
    const refreshed = h.localRefresh.calls.mostRecent().args[0] as NotificationPreferences;
    expect(refreshed.canteens.map(c => c.canteen.id)).toEqual([2]);
  });

  it('preserves a preference update made immediately after start is called', async () => {
    const h = harness();
    h.prefs = preferences([1]);
    const coordinator = new NotificationCoordinator(h.ports);
    const starting = coordinator.start();
    const updating = coordinator.reconcile(preferences([2]));
    await Promise.all([starting, updating]);
    const refreshed = h.localRefresh.calls.mostRecent().args[0] as NotificationPreferences;
    expect(refreshed.canteens.map(c => c.canteen.id)).toEqual([2]);
  });

  it('never resumes local scheduling when PUSH is offline', async () => {
    const h = harness({ version: 1, mode: 'PUSH', promptSeen: true, consent: true, tokenKey: 'installation-1', confirmedTopics: [topic1], cleanupTopics: [] });
    h.fail.add('getToken');
    const coordinator = new NotificationCoordinator(h.ports);
    await expectAsync(coordinator.start()).toBeRejected();
    await expectAsync(coordinator.reconcile(preferences([2]))).toBeRejected();
    expect(h.localRefresh).not.toHaveBeenCalled();
    expect(h.calls).not.toContain('resumeLocal');
    expect(h.saved?.mode).toBe('PUSH');
  });
});
