import { Subject } from 'rxjs';
import { NotificationsService } from './notifications.service';

describe('push integration', () => {
  const settings = { notifications: true, notificationsDay: 0, notificationsTimeHour: 12, notificationsTimeMinute: 0 };
  const make = () => {
    const saved = new Map<string, any>([['halfHourPromptSeen', true]]);
    const settingsService = { ready: Promise.resolve(), updatedSettings: new Subject<any>(), updatedCanteens: new Subject<any>(),
      getSettings: async () => settings, getMyCanteens: async (): Promise<any[]> => [],
      updateSettings: jasmine.createSpy('updateSettings').and.resolveTo() };
    const eventsService = { events: new Subject<any>() };
    const local = { refresh: jasmine.createSpy('refresh').and.resolveTo(), prepareRestore: jasmine.createSpy('prepareRestore'),
      cancelPending: jasmine.createSpy('cancelPending').and.resolveTo(), pause: jasmine.createSpy('pause'), resume: jasmine.createSpy('resume'),
      permissionStatus: jasmine.createSpy('permissionStatus').and.resolveTo('granted') };
    const push = { permissions: jasmine.createSpy('permissions').and.resolveTo('granted'), requestPermissions: jasmine.createSpy('requestPermissions').and.resolveTo('granted'),
      getTokenKey: jasmine.createSpy('getTokenKey').and.resolveTo('token'), subscribe: jasmine.createSpy('subscribe').and.resolveTo(),
      unsubscribe: jasmine.createSpy('unsubscribe').and.resolveTo(), listen: jasmine.createSpy('listen').and.resolveTo(),
      isConfigured: jasmine.createSpy('isConfigured').and.resolveTo(false) };
    const storage = { get: async (key: string) => saved.get(key), set: async (key: string, value: any) => { saved.set(key, value); } };
    let dismiss!: (value: { role?: string }) => void;
    const dismissed = new Promise<{ role?: string }>(resolve => { dismiss = resolve; });
    const alert = { create: jasmine.createSpy('create').and.resolveTo({ present: async () => undefined, onDidDismiss: () => dismissed }) };
    const service = new NotificationsService(settingsService as any, eventsService as any, local as any, push as any, storage as any, alert as any);
    return { service, settingsService, eventsService, local, push, alert, saved, storage, dismiss };
  };

  it('does not call native plugins or display the consent dialog in the browser', async () => {
    const { service, local, push, alert } = make();
    await Promise.all([service.initialize(), service.initialize()]);
    expect(local.resume).not.toHaveBeenCalled();
    expect(push.permissions).not.toHaveBeenCalled();
    expect(push.listen).not.toHaveBeenCalled();
    expect(alert.create).not.toHaveBeenCalled();
  });

  it('keeps a legacy time and local alarms on dismissal, then saves only after explicit confirmation', async () => {
    const { service, settingsService, local, push, alert, saved, dismiss } = make();
    (service as any).isNative = true;
    saved.delete('halfHourPromptSeen');
    const legacy = { ...settings, notificationsTimeMinute: 50, notificationsDay: 1 };
    let current = legacy;
    settingsService.getSettings = async () => current;
    settingsService.updateSettings = jasmine.createSpy('updateSettings').and.callFake(async (next: typeof legacy) => {
      current = next;
      settingsService.updatedSettings.next(next);
    });
    saved.set('pushNotificationState', { mode: 'LOCAL', promptSeen: true, consent: false, confirmedTopics: [], cleanupTopics: [] });
    const first = service.initialize();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(push.listen).toHaveBeenCalled();
    expect(alert.create).toHaveBeenCalledTimes(1);
    expect(alert.create.calls.mostRecent().args[0].message).toContain('13:00');
    expect(current).toEqual(legacy);
    dismiss({ role: 'backdrop' });
    await first;
    expect(settingsService.updateSettings).not.toHaveBeenCalled();
    expect(local.cancelPending).not.toHaveBeenCalled();
    expect(current).toEqual(legacy);
    await service.retry();
    expect(alert.create).toHaveBeenCalledTimes(1);
    await service.activatePush();
    expect(push.requestPermissions).not.toHaveBeenCalled();
    expect(local.cancelPending).not.toHaveBeenCalled();
    expect(service.status$.value.mode).toBe('LOCAL');
    expect(service.status$.value.message).toContain(':00 o :30');
  });

  it('confirms the next midnight without changing a concurrent day setting', async () => {
    const { service, settingsService, alert, saved, dismiss } = make();
    (service as any).isNative = true;
    saved.delete('halfHourPromptSeen');
    let current = { ...settings, notificationsTimeHour: 23, notificationsTimeMinute: 50 };
    settingsService.getSettings = async () => current;
    settingsService.updateSettings.and.callFake(async (next: typeof current) => {
      current = next;
      settingsService.updatedSettings.next(next);
    });
    saved.set('pushNotificationState', { mode: 'LOCAL', promptSeen: true, consent: false, confirmedTopics: [], cleanupTopics: [] });
    const startup = service.initialize();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(alert.create.calls.mostRecent().args[0].message).toContain('00:00 (mezzanotte del giorno seguente)');
    current = { ...current, notificationsDay: 1 };
    dismiss({ role: 'confirm' });
    await startup;
    expect(current).toEqual({ notifications: true, notificationsDay: 1, notificationsTimeHour: 0, notificationsTimeMinute: 0 });
    expect(saved.get('halfHourPromptSeen')).toBeTrue();
  });

  it('does not replace a newer time when the original settings object changes during the prompt', async () => {
    const { service, settingsService, saved, dismiss } = make();
    (service as any).isNative = true;
    saved.delete('halfHourPromptSeen');
    const current = { ...settings, notificationsTimeMinute: 20 };
    settingsService.getSettings = async () => current;
    saved.set('pushNotificationState', { mode: 'LOCAL', promptSeen: true, consent: false, confirmedTopics: [], cleanupTopics: [] });
    const startup = service.initialize();
    await new Promise(resolve => setTimeout(resolve, 0));
    current.notificationsTimeHour = 13;
    current.notificationsTimeMinute = 0;
    dismiss({ role: 'confirm' });
    await startup;
    expect(settingsService.updateSettings).not.toHaveBeenCalled();
    expect(current.notificationsTimeHour).toBe(13);
    expect(current.notificationsTimeMinute).toBe(0);
  });

  it('initializes once and deferring leaves local scheduling active', async () => {
    const { service, local, push, alert, saved } = make();
    (service as any).isNative = true;
    await Promise.all([service.initialize(), service.initialize()]);
    expect(local.resume).toHaveBeenCalledTimes(1);
    expect(alert.create).toHaveBeenCalledTimes(1);
    expect(saved.get('pushNotificationState').promptSeen).toBeTrue();
    await service.deferPush();
    expect(saved.get('pushNotificationState').promptSeen).toBeTrue();
    expect(saved.get('pushNotificationState').consent).toBeFalse();
    expect(push.getTokenKey).not.toHaveBeenCalled();
    expect(service.status$.value.mode).toBe('LOCAL');
  });

  it('reminds only at the next launch, while defer persists across launches', async () => {
    const h = make();
    (h.service as any).isNative = true;
    await h.service.initialize();
    expect(h.saved.get('pushNotificationState').promptSeen).toBeTrue();
    expect(h.alert.create.calls.mostRecent().args[0].buttons.map((button: any) => button.text)).toContain('Ricordamelo pi\u00f9 tardi');
    await h.alert.create.calls.mostRecent().args[0].buttons.find((button: any) => button.role === 'remind').handler();
    h.dismiss({ role: 'remind' });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(h.local.refresh).toHaveBeenCalled();
    expect(h.push.requestPermissions).not.toHaveBeenCalled();
    expect(h.push.getTokenKey).not.toHaveBeenCalled();
    expect(h.push.subscribe).not.toHaveBeenCalled();
    await h.service.retry();
    expect(h.alert.create).toHaveBeenCalledTimes(1);
    expect(h.saved.get('pushNotificationState')?.consent).not.toBeTrue();
    expect(h.saved.get('pushNotificationState')?.promptSeen).not.toBeTrue();
    const second = make();
    second.storage.get = h.storage.get;
    second.storage.set = h.storage.set;
    (second.service as any).isNative = true;
    await second.service.initialize();
    expect(second.alert.create).toHaveBeenCalledTimes(1);
    second.dismiss({ role: 'defer' });
    await new Promise(resolve => setTimeout(resolve, 0));
    const third = make();
    third.storage.get = h.storage.get;
    third.storage.set = h.storage.set;
    (third.service as any).isNative = true;
    await third.service.initialize();
    expect(third.alert.create).not.toHaveBeenCalled();
    expect(h.saved.get('pushNotificationState').consent).toBeFalse();
  });

  it('settles a reminder when activation from settings cannot reach Firebase', async () => {
    const h = make();
    (h.service as any).isNative = true;
    await h.service.initialize();
    await h.alert.create.calls.mostRecent().args[0].buttons.find((button: any) => button.role === 'remind').handler();
    h.dismiss({ role: 'remind' });
    await new Promise(resolve => setTimeout(resolve, 0));
    await h.service.activatePush();
    expect(h.saved.get('pushNotificationState').promptSeen).toBeTrue();
    expect(h.saved.get('pushNotificationState').consent).toBeFalse();
    expect(h.push.requestPermissions).not.toHaveBeenCalled();
  });

  it('keeps local alarms when Firebase is unconfigured', async () => {
    const { service, local, push } = make();
    (service as any).isNative = true;
    await service.initialize();
    await service.activatePush();
    expect(push.requestPermissions).not.toHaveBeenCalled();
    expect(local.cancelPending).not.toHaveBeenCalled();
    expect(service.status$.value.mode).toBe('LOCAL');
    expect(service.status$.value.message).toContain('Firebase non configurato');
    push.isConfigured.and.rejectWith(new Error('technical failure'));
    await service.activatePush();
    expect(service.status$.value.message).toBe('Impossibile aggiornare le notifiche. Riprova pi\u00f9 tardi.');
  });

  it('continues refreshing local alarms after the user defers', async () => {
    const { service, settingsService, local, dismiss } = make();
    (service as any).isNative = true;
    await service.initialize();
    settingsService.updatedSettings.next(settings);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(local.refresh).not.toHaveBeenCalled();
    dismiss({ role: 'defer' });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(local.refresh).toHaveBeenCalled();
    expect(local.cancelPending).not.toHaveBeenCalled();
  });

  it('keeps local mode running and retries failed listener registration on resume', async () => {
    const { service, local, push } = make();
    (service as any).isNative = true;
    push.listen.and.rejectWith(new Error('listener unavailable'));
    await service.initialize();
    expect(local.resume).toHaveBeenCalledTimes(1);
    expect(service.status$.value.mode).toBe('LOCAL');
    push.listen.and.resolveTo();
    await service.retry();
    expect(push.listen).toHaveBeenCalledTimes(2);
    expect(local.resume).toHaveBeenCalledTimes(1);
  });

  it('does not record the consent dialog as seen if it could not be presented', async () => {
    const { service, alert, saved, local } = make();
    (service as any).isNative = true;
    alert.create.and.resolveTo({ present: async () => { throw new Error('modal unavailable'); }, onDidDismiss: () => new Promise(() => undefined) });
    await service.initialize();
    expect(saved.has('pushNotificationState')).toBeFalse();
    expect(local.cancelPending).not.toHaveBeenCalled();
    expect(service.status$.value.mode).toBe('LOCAL');
  });

  it('shows a denied local permission without retrying the OS prompt', async () => {
    const { service, local, dismiss } = make();
    (service as any).isNative = true;
    local.permissionStatus.and.resolveTo('denied');
    await service.initialize();
    expect(service.status$.value.sync).toBe('DENIED');
    dismiss({ role: 'defer' });
    await new Promise(resolve => setTimeout(resolve, 0));
    await service.retry();
    expect(service.status$.value.sync).toBe('DENIED');
  });

  it('reconciles the latest preference once when settings change during listener setup', async () => {
    const { service, settingsService, push, saved, alert } = make();
    (service as any).isNative = true;
    const school = { name: 'Scuola', notifications: true, canteen: { id: 1 } };
    let current = { ...settings };
    settingsService.getSettings = async () => current;
    settingsService.getMyCanteens = async () => [school];
    const oldTopic = 'menu_v1_test_s1_h1200_d0';
    saved.set('pushNotificationState', {
      version: 1, mode: 'PUSH', promptSeen: true, consent: true,
      tokenKey: 'token', confirmedTopics: [oldTopic], cleanupTopics: [],
    });
    let release!: () => void;
    push.listen.and.returnValue(new Promise<void>(resolve => { release = resolve; }));
    const initializing = service.initialize();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(push.listen).toHaveBeenCalledTimes(1);
    current = { ...current, notificationsTimeMinute: 10 };
    settingsService.updatedSettings.next(current);
    current = { ...current, notificationsDay: 1 };
    settingsService.updatedSettings.next(current);
    release();
    await initializing;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(push.unsubscribe).toHaveBeenCalledOnceWith(oldTopic);
    expect(push.subscribe).toHaveBeenCalledOnceWith('menu_v1_test_s1_h1210_d1');
    expect(alert.create).not.toHaveBeenCalled();
  });

  it('observes changes after an offline PUSH startup and retries without re-prompting', async () => {
    const { service, settingsService, push, saved, alert, local } = make();
    (service as any).isNative = true;
    const school = { name: 'Scuola', notifications: true, canteen: { id: 1 } };
    let current = { ...settings };
    settingsService.getSettings = async () => current;
    settingsService.getMyCanteens = async () => [school];
    saved.set('pushNotificationState', {
      version: 1, mode: 'PUSH', promptSeen: true, consent: true,
      tokenKey: 'token', confirmedTopics: ['menu_v1_test_s1_h1200_d0'], cleanupTopics: [],
    });
    push.permissions.and.rejectWith(new Error('offline'));
    await service.initialize();
    expect(service.status$.value.mode).toBe('PUSH');
    push.permissions.and.resolveTo('granted');
    current = { ...current, notificationsTimeMinute: 10 };
    settingsService.updatedSettings.next(current);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(push.unsubscribe).toHaveBeenCalledOnceWith('menu_v1_test_s1_h1200_d0');
    expect(push.subscribe).toHaveBeenCalledOnceWith('menu_v1_test_s1_h1210_d0');
    expect(local.resume).not.toHaveBeenCalled();
    expect(alert.create).not.toHaveBeenCalled();
  });

  it('retries a failed PUSH startup when connectivity returns in foreground', async () => {
    let online: EventListener | undefined;
    spyOn(window, 'addEventListener').and.callFake((type: string, listener: EventListenerOrEventListenerObject) => {
      if (type === 'online') online = listener as EventListener;
    });
    const { service, push, saved, alert } = make();
    (service as any).isNative = true;
    saved.set('pushNotificationState', {
      version: 1, mode: 'PUSH', promptSeen: true, consent: true,
      tokenKey: 'token', confirmedTopics: [], cleanupTopics: [],
    });
    push.permissions.and.rejectWith(new Error('offline'));
    await service.initialize();
    expect(service.status$.value.mode).toBe('PUSH');
    expect(online).toBeDefined();
    push.permissions.and.resolveTo('granted');
    online?.(new Event('online'));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(push.permissions).toHaveBeenCalledTimes(2);
    expect(service.status$.value.sync).toBe('READY');
    expect(alert.create).not.toHaveBeenCalled();
  });

  it('shows persisted PUSH as pending while startup subscription is unresolved', async () => {
    const { service, settingsService, push, saved } = make();
    (service as any).isNative = true;
    settingsService.getMyCanteens = async () => [{ name: 'Scuola', notifications: true, canteen: { id: 1 } }];
    saved.set('pushNotificationState', {
      version: 1, mode: 'PUSH', promptSeen: true, consent: true,
      tokenKey: 'token', confirmedTopics: [], cleanupTopics: [],
    });
    let release!: () => void;
    push.subscribe.and.returnValue(new Promise<void>(resolve => { release = resolve; }));
    const initializing = service.initialize();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(push.subscribe).toHaveBeenCalled();
    expect(service.status$.value).toEqual(jasmine.objectContaining({ mode: 'PUSH', sync: 'PENDING' }));
    release();
    await initializing;
    expect(service.status$.value).toEqual(jasmine.objectContaining({ mode: 'PUSH', sync: 'READY' }));
  });

  it('shows PUSH pending while a disabled preference awaits unsubscribe', async () => {
    const { service, settingsService, push, saved, local } = make();
    (service as any).isNative = true;
    let current = { ...settings };
    settingsService.getSettings = async () => current;
    settingsService.getMyCanteens = async () => [{ name: 'Scuola', notifications: true, canteen: { id: 1 } }];
    saved.set('pushNotificationState', {
      version: 1, mode: 'PUSH', promptSeen: true, consent: true,
      tokenKey: 'token', confirmedTopics: ['menu_v1_test_s1_h1200_d0'], cleanupTopics: [],
    });
    await service.initialize();
    let release!: () => void;
    push.unsubscribe.and.returnValue(new Promise<void>(resolve => { release = resolve; }));
    current = { ...current, notifications: false };
    settingsService.updatedSettings.next(current);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(push.unsubscribe).toHaveBeenCalled();
    expect(service.status$.value).toEqual(jasmine.objectContaining({ mode: 'PUSH', sync: 'PENDING' }));
    expect(local.resume).not.toHaveBeenCalled();
    release();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(service.status$.value).toEqual(jasmine.objectContaining({ mode: 'PUSH', sync: 'READY' }));
  });

  for (const source of ['settings', 'events']) {
    it(`reconciles a LOCAL ${source} change while stored state is loading`, async () => {
      const { service, settingsService, eventsService, local, push, alert, saved, storage } = make();
      (service as any).isNative = true;
      saved.set('pushNotificationState', {
        version: 1, mode: 'LOCAL', promptSeen: true, consent: false,
        confirmedTopics: [], cleanupTopics: [],
      });
      let release!: () => void;
      const gate = new Promise<void>(resolve => { release = resolve; });
      const originalGet = storage.get;
      storage.get = async (key: string) => { await gate; return originalGet(key); };
      const initializing = service.initialize();
      await new Promise(resolve => setTimeout(resolve, 0));
      if (source === 'settings') settingsService.updatedSettings.next(settings);
      else eventsService.events.next([]);
      release();
      await initializing;
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(local.refresh).toHaveBeenCalledTimes(1);
      expect(local.cancelPending).not.toHaveBeenCalled();
      expect(push.permissions).not.toHaveBeenCalled();
      expect(alert.create).not.toHaveBeenCalled();
    });
  }

  it('holds an early LOCAL change until the first-choice dialog is dismissed', async () => {
    const { service, settingsService, local, alert, storage, dismiss } = make();
    (service as any).isNative = true;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const originalGet = storage.get;
    storage.get = async (key: string) => { await gate; return originalGet(key); };
    const initializing = service.initialize();
    await new Promise(resolve => setTimeout(resolve, 0));
    settingsService.updatedSettings.next(settings);
    release();
    await initializing;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(alert.create).toHaveBeenCalledTimes(1);
    expect(local.refresh).not.toHaveBeenCalled();
    expect(local.cancelPending).not.toHaveBeenCalled();
    dismiss({ role: 'defer' });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(local.refresh).toHaveBeenCalledTimes(1);
  });

  it('retries the latest settings once after a pending PUSH startup fails', async () => {
    const { service, settingsService, push, alert, saved, storage, local } = make();
    (service as any).isNative = true;
    const school = { name: 'Scuola', notifications: true, canteen: { id: 1 } };
    let current = { ...settings };
    settingsService.getSettings = async () => current;
    settingsService.getMyCanteens = async () => [school];
    saved.set('pushNotificationState', {
      version: 1, mode: 'PUSH', promptSeen: true, consent: true,
      tokenKey: 'token', confirmedTopics: ['menu_v1_test_s1_h1200_d0'], cleanupTopics: [],
    });
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const originalGet = storage.get;
    storage.get = async (key: string) => { await gate; return originalGet(key); };
    let attempts = 0;
    push.permissions.and.callFake(async () => {
      if (++attempts === 1) throw new Error('offline');
      return 'granted';
    });
    const initializing = service.initialize();
    await new Promise(resolve => setTimeout(resolve, 0));
    current = { ...current, notificationsTimeMinute: 10 };
    settingsService.updatedSettings.next(current);
    release();
    await initializing;
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(push.permissions).toHaveBeenCalledTimes(2);
    expect(push.unsubscribe).toHaveBeenCalledOnceWith('menu_v1_test_s1_h1200_d0');
    expect(push.subscribe).toHaveBeenCalledOnceWith('menu_v1_test_s1_h1210_d0');
    expect(local.resume).not.toHaveBeenCalled();
    expect(alert.create).not.toHaveBeenCalled();
  });

  it('shows PUSH pending while a rotated token awaits native subscription', async () => {
    const { service, settingsService, push, saved } = make();
    (service as any).isNative = true;
    settingsService.getMyCanteens = async () => [{ name: 'Scuola', notifications: true, canteen: { id: 1 } }];
    saved.set('pushNotificationState', {
      version: 1, mode: 'PUSH', promptSeen: true, consent: true,
      tokenKey: 'token', confirmedTopics: ['menu_v1_test_s1_h1200_d0'], cleanupTopics: [],
    });
    await service.initialize();
    push.getTokenKey.and.resolveTo('rotated');
    let release!: () => void;
    push.subscribe.and.returnValue(new Promise<void>(resolve => { release = resolve; }));
    const tokenChanged = push.listen.calls.mostRecent().args[0];
    tokenChanged();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(push.subscribe).toHaveBeenCalled();
    expect(service.status$.value).toEqual(jasmine.objectContaining({ mode: 'PUSH', sync: 'PENDING' }));
    release();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(service.status$.value).toEqual(jasmine.objectContaining({ mode: 'PUSH', sync: 'READY' }));
  });

  it('keeps a delayed preference change when a token rotates before it is read', async () => {
    const { service, settingsService, push, saved, alert, local } = make();
    (service as any).isNative = true;
    const school = { name: 'Scuola', notifications: true, canteen: { id: 1 } };
    settingsService.getMyCanteens = async () => [school];
    saved.set('pushNotificationState', {
      version: 1, mode: 'PUSH', promptSeen: true, consent: true,
      tokenKey: 'token', confirmedTopics: ['menu_v1_test_s1_h1200_d0'], cleanupTopics: [],
    });
    await service.initialize();
    let release!: (value: typeof settings) => void;
    settingsService.getSettings = () => new Promise(resolve => { release = resolve; });
    settingsService.updatedSettings.next({ ...settings, notificationsTimeMinute: 10 });
    await new Promise(resolve => setTimeout(resolve, 0));
    push.getTokenKey.and.resolveTo('rotated');
    push.listen.calls.mostRecent().args[0]();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(service.status$.value).toEqual(jasmine.objectContaining({ mode: 'PUSH', sync: 'PENDING' }));
    release({ ...settings, notificationsTimeMinute: 10 });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(push.subscribe).toHaveBeenCalledWith('menu_v1_test_s1_h1210_d0');
    expect(push.unsubscribe).toHaveBeenCalledWith('menu_v1_test_s1_h1200_d0');
    expect(saved.get('pushNotificationState').confirmedTopics).toEqual(['menu_v1_test_s1_h1210_d0']);
    expect(service.status$.value).toEqual(jasmine.objectContaining({ mode: 'PUSH', sync: 'READY' }));
    expect(local.resume).not.toHaveBeenCalled();
    expect(alert.create).not.toHaveBeenCalled();
  });

  it('still listens for notification clicks when PUSH startup fails', async () => {
    const { service, settingsService, push, saved } = make();
    (service as any).isNative = true;
    settingsService.getMyCanteens = async () => [{ name: 'Scuola', notifications: true, canteen: { id: 1 } }];
    saved.set('pushNotificationState', {
      version: 1, mode: 'PUSH', promptSeen: true, consent: true,
      tokenKey: 'token', confirmedTopics: [], cleanupTopics: [],
    });
    push.subscribe.and.rejectWith(new Error('offline'));
    await service.initialize();
    expect(push.listen).toHaveBeenCalledTimes(1);
    expect(service.status$.value).toEqual(jasmine.objectContaining({ mode: 'PUSH', sync: 'PENDING' }));
  });
});
