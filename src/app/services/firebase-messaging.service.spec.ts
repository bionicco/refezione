import { FirebaseMessagingService } from './firebase-messaging.service';

describe('FirebaseMessagingService', () => {
  let service: FirebaseMessagingService;

  beforeEach(() => { service = new FirebaseMessagingService(); });

  it('preserves the distinction between prompt, granted and denied', async () => {
    const check = jasmine.createSpy('checkPermissions');
    (service as any).messaging = { checkPermissions: check };
    check.and.resolveTo({ receive: 'prompt' });
    expect(await service.permissions()).toBe('prompt');
    check.and.resolveTo({ receive: 'granted' });
    expect(await service.permissions()).toBe('granted');
    check.and.resolveTo({ receive: 'denied' });
    expect(await service.permissions()).toBe('denied');
  });

  it('uses a stable local token fingerprint and detects rotation', async () => {
    const getToken = jasmine.createSpy('getToken');
    (service as any).messaging = { getToken };
    getToken.and.resolveTo({ token: 'first-token' });
    const first = await service.getTokenKey();
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(first).not.toContain('first-token');
    expect(await service.getTokenKey()).toBe(first);
    getToken.and.resolveTo({ token: 'rotated-token' });
    expect(await service.getTokenKey()).not.toBe(first);
  });

  it('registers one listener set and removes partial registrations after failure', async () => {
    const remove = jasmine.createSpy('remove').and.resolveTo();
    const addListener = jasmine.createSpy('addListener').and.callFake(async (eventName: string) => {
      if (eventName === 'notificationReceived') throw new Error('listener unavailable');
      return { remove };
    });
    (service as any).messaging = { addListener };
    await expectAsync(service.listen(() => undefined)).toBeRejected();
    expect(remove).toHaveBeenCalledTimes(1);
    addListener.and.callFake(async () => ({ remove }));
    await Promise.all([service.listen(() => undefined), service.listen(() => undefined)]);
    expect(addListener).toHaveBeenCalledTimes(5);
  });

  it('sends received and clicked notifications to the presenter and still emits them', async () => {
    const presenter = { handleReceived: jasmine.createSpy('handleReceived').and.resolveTo(), handleAction: jasmine.createSpy('handleAction').and.rejectWith(new Error('boom')) };
    const withPresenter = new FirebaseMessagingService(presenter as any);
    const listeners: Record<string, (event: any) => void> = {};
    (withPresenter as any).messaging = { addListener: async (name: string, fn: any) => { listeners[name] = fn; return { remove: async () => undefined }; } };
    const emitted: unknown[] = [];
    withPresenter.received$.subscribe(value => emitted.push(value));
    await withPresenter.listen(() => undefined);
    const notification = { title: 't', data: { schoolId: '1' } };
    listeners['notificationReceived']({ notification });
    expect(() => listeners['notificationActionPerformed']({ notification: { ...notification, id: 'x' }, actionId: 'tap' })).not.toThrow();
    await Promise.resolve();
    expect(presenter.handleReceived).toHaveBeenCalledOnceWith(notification);
    expect(presenter.handleAction).toHaveBeenCalledTimes(1);
    expect(emitted).toEqual([notification]);
  });
});
