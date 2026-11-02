import { Subject } from 'rxjs';
import { NotificationsService } from './notifications.service';

describe('push integration', () => {
  const settings = { notifications: true, notificationsDay: 0, notificationsTimeHour: 12, notificationsTimeMinute: 0 };
  const make = () => {
    const saved = new Map<string, any>();
    const settingsService = { ready: Promise.resolve(), updatedSettings: new Subject<any>(), updatedCanteens: new Subject<any>(),
      getSettings: async () => settings, getMyCanteens: async () => [] };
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
    return { service, settingsService, local, push, alert, saved, dismiss };
  };

  it('does not call native plugins or display the consent dialog in the browser', async () => {
    const { service, local, push, alert } = make();
    await Promise.all([service.initialize(), service.initialize()]);
    expect(local.resume).not.toHaveBeenCalled();
    expect(push.permissions).not.toHaveBeenCalled();
    expect(push.listen).not.toHaveBeenCalled();
    expect(alert.create).not.toHaveBeenCalled();
  });

  it('initializes once and deferring leaves local scheduling active', async () => {
    const { service, local, push, alert, saved } = make();
    (service as any).isNative = true;
    await Promise.all([service.initialize(), service.initialize()]);
    expect(local.resume).toHaveBeenCalledTimes(1);
    expect(alert.create).toHaveBeenCalledTimes(1);
    expect(saved.get('pushNotificationState').promptSeen).toBeTrue();
    expect(saved.get('pushNotificationState').consent).toBeFalse();
    await service.deferPush();
    expect(push.getTokenKey).not.toHaveBeenCalled();
    expect(service.status$.value.mode).toBe('LOCAL');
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
});
