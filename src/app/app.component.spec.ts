import { AppComponent } from './app.component';

describe('AppComponent notifications bootstrap', () => {
  it('waits for platform and storage before initializing once', async () => {
    let platformReady!: () => void;
    let storageReady!: () => void;
    const platform = { ready: () => new Promise<void>(resolve => { platformReady = resolve; }), backButton: { subscribeWithPriority: () => undefined } };
    const settings = { ready: new Promise<void>(resolve => { storageReady = resolve; }) };
    const notifications = { initialize: jasmine.createSpy('initialize').and.resolveTo(), retry: jasmine.createSpy('retry').and.resolveTo() };
    new AppComponent(platform as any, {} as any, settings as any, notifications as any);
    expect(notifications.initialize).not.toHaveBeenCalled();
    platformReady();
    await Promise.resolve();
    expect(notifications.initialize).not.toHaveBeenCalled();
    storageReady();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(notifications.initialize).toHaveBeenCalledTimes(1);
  });
});
