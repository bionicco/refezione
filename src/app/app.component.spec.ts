import { AppComponent } from './app.component';

describe('AppComponent notifications bootstrap', () => {
  it('waits for platform and storage before initializing once', async () => {
    let platformReady!: () => void;
    let storageReady!: () => void;
    const platform = { ready: () => new Promise<void>(resolve => { platformReady = resolve; }), backButton: { subscribeWithPriority: () => undefined } };
    const settings = { ready: new Promise<void>(resolve => { storageReady = resolve; }) };
    const notifications = { initialize: jasmine.createSpy('initialize').and.resolveTo(), retry: jasmine.createSpy('retry').and.resolveTo() };
    new AppComponent(platform as any, {} as any, settings as any, notifications as any, { create: jasmine.createSpy('create') } as any);
    expect(notifications.initialize).not.toHaveBeenCalled();
    platformReady();
    await Promise.resolve();
    expect(notifications.initialize).not.toHaveBeenCalled();
    storageReady();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(notifications.initialize).toHaveBeenCalledTimes(1);
  });

  it('shows discovery once and records acknowledgement', async () => {
    const alert = { present: jasmine.createSpy('present').and.resolveTo() };
    let acknowledged!: () => void;
    const alerts = { create: jasmine.createSpy('create').and.callFake(async (options: any) => { acknowledged = options.buttons[0].handler; return alert; }) };
    const settings = { ready: Promise.resolve(), hasSeenReportsDiscovery: jasmine.createSpy().and.resolveTo(false), markReportsDiscoverySeen: jasmine.createSpy().and.resolveTo() };
    const notifications = { initialize: jasmine.createSpy().and.resolveTo(), retry: jasmine.createSpy().and.resolveTo() };
    new AppComponent({ ready: () => Promise.resolve(), backButton: { subscribeWithPriority: () => undefined } } as any, {} as any, settings as any, notifications as any, alerts as any);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(alerts.create).toHaveBeenCalled();
    expect(alert.present).toHaveBeenCalled();
    acknowledged();
    expect(settings.markReportsDiscoverySeen).toHaveBeenCalled();
  });

  it('skips discovery after acknowledgement', async () => {
    const alerts = { create: jasmine.createSpy('create') };
    const settings = { ready: Promise.resolve(), hasSeenReportsDiscovery: jasmine.createSpy().and.resolveTo(true), markReportsDiscoverySeen: jasmine.createSpy() };
    const notifications = { initialize: jasmine.createSpy().and.resolveTo(), retry: jasmine.createSpy().and.resolveTo() };
    new AppComponent({ ready: () => Promise.resolve(), backButton: { subscribeWithPriority: () => undefined } } as any, {} as any, settings as any, notifications as any, alerts as any);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(alerts.create).not.toHaveBeenCalled();
  });
});
