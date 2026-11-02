import { NavigationEnd } from '@angular/router';
import { Subject } from 'rxjs';
import { NotificationPresenter, parsePushData } from './notification-presentation';

describe('parsePushData', () => {
  const valid = { schemaVersion: '1', kind: 'MENU', schoolId: '12', menuDate: '2026-10-27', deliveryId: 'abc123DEF_-' };

  it('accepts a complete payload and keeps only the contract fields', () => {
    expect(parsePushData({ ...valid, token: 'secret-fcm-token', extra: 1 })).toEqual(valid as any);
    expect(parsePushData({ ...valid, kind: 'NO_FUTURE_MENU' })?.kind).toBe('NO_FUTURE_MENU');
  });

  it('rejects unknown or malformed payloads instead of routing them', () => {
    const bad: unknown[] = [
      undefined, null, 'x', 1, [], {},
      { ...valid, schemaVersion: '2' }, { ...valid, schemaVersion: 1 },
      { ...valid, kind: 'OTHER' }, { ...valid, kind: undefined },
      { ...valid, schoolId: '0' }, { ...valid, schoolId: '-3' }, { ...valid, schoolId: '1.5' },
      { ...valid, schoolId: '012' }, { ...valid, schoolId: 12 }, { ...valid, schoolId: '' },
      { ...valid, schoolId: '99999999999999999999' },
      { ...valid, menuDate: '2026-02-30' }, { ...valid, menuDate: '2026-1-1' }, { ...valid, menuDate: '27/10/2026' },
      { ...valid, menuDate: undefined },
      { ...valid, deliveryId: '' }, { ...valid, deliveryId: 5 }, { ...valid, deliveryId: '../x?token=1' },
    ];
    bad.forEach(input => expect(parsePushData(input)).withContext(JSON.stringify(input)).toBeNull());
  });
});

describe('NotificationPresenter', () => {
  const data = { schemaVersion: '1', kind: 'MENU', schoolId: '2', menuDate: '2026-10-27', deliveryId: 'd1' } as const;
  const school = (id: number, notifications = true) => ({ name: `S${id}`, notifications, canteen: { id } });

  const make = (options: { navigated?: boolean; canteens?: any[]; notifications?: boolean } = {}) => {
    const events = new Subject<any>();
    const router = { navigated: options.navigated ?? true, events, navigate: jasmine.createSpy('navigate').and.resolveTo(true) };
    let platformReady!: () => void;
    const platformPromise = new Promise<string>(resolve => { platformReady = () => resolve('ok'); });
    const platform = { ready: () => platformPromise };
    let settingsReady!: () => void;
    const canteens = options.canteens ?? [school(1), school(2)];
    const settings = {
      ready: new Promise<void>(resolve => { settingsReady = resolve; }),
      getCanteen: jasmine.createSpy('getCanteen').and.callFake(async (id: number) => canteens.find(c => c.canteen.id === id)),
      getSettings: async () => ({ notifications: options.notifications ?? true }),
      presentToast: jasmine.createSpy('presentToast').and.resolveTo(),
      addCanteen: jasmine.createSpy('addCanteen'), addNewCanteen: jasmine.createSpy('addNewCanteen'),
      saveCanteens: jasmine.createSpy('saveCanteens'), updateCanteen: jasmine.createSpy('updateCanteen'),
    };
    const alert = { present: jasmine.createSpy('present').and.resolveTo() };
    const alerts = { create: jasmine.createSpy('create').and.resolveTo(alert) };
    const presenter = new NotificationPresenter(router as any, platform as any, settings as any, alerts as any);
    const ready = () => { platformReady(); settingsReady(); };
    return { presenter, router, settings, alerts, ready, events };
  };

  describe('openPush', () => {
    it('does nothing until platform, storage and router are ready (cold start)', async () => {
      const { presenter, router, ready, events } = make({ navigated: false });
      const opened = presenter.openPush(data);
      await Promise.resolve();
      ready();
      await new Promise(resolve => setTimeout(resolve));
      expect(router.navigate).not.toHaveBeenCalled();
      events.next(new NavigationEnd(1, '/', '/'));
      await opened;
      expect(router.navigate).toHaveBeenCalledTimes(1);
    });

    it('opens the menu page with only validated school, date and kind', async () => {
      const { presenter, router, ready } = make();
      ready();
      await presenter.openPush({ ...data, token: 'secret' } as any);
      expect(router.navigate).toHaveBeenCalledOnceWith(['/canteen-menu'], { queryParams: { id: '2', menuDate: '2026-10-27', kind: 'MENU' } });
      expect(JSON.stringify(router.navigate.calls.allArgs())).not.toContain('secret');
    });

    it('routes two schools to the right one and keeps NO_FUTURE_MENU', async () => {
      const { presenter, router, ready } = make();
      ready();
      await presenter.openPush({ ...data, schoolId: '1' });
      await presenter.openPush({ ...data, kind: 'NO_FUTURE_MENU' });
      expect(router.navigate.calls.argsFor(0)[1]).toEqual({ queryParams: { id: '1', menuDate: '2026-10-27', kind: 'MENU' } });
      expect(router.navigate.calls.argsFor(1)[1]).toEqual({ queryParams: { id: '2', menuDate: '2026-10-27', kind: 'NO_FUTURE_MENU' } });
    });

    it('never recreates a removed school and explains why nothing opened', async () => {
      const { presenter, router, settings, ready } = make({ canteens: [school(1)] });
      ready();
      await presenter.openPush(data);
      expect(router.navigate).not.toHaveBeenCalled();
      expect(settings.presentToast).toHaveBeenCalledTimes(1);
      expect(settings.presentToast.calls.mostRecent().args[0]).toContain('non è più');
      expect(settings.addCanteen).not.toHaveBeenCalled();
      expect(settings.addNewCanteen).not.toHaveBeenCalled();
      expect(settings.saveCanteens).not.toHaveBeenCalled();
      expect(settings.updateCanteen).not.toHaveBeenCalled();
    });

    it('ignores an invalid payload without throwing', async () => {
      const { presenter, router, ready } = make();
      ready();
      await expectAsync(presenter.openPush({ ...data, schoolId: 'x' } as any)).toBeResolved();
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('presentForeground', () => {
    it('shows an openable alert for a valid message of a selected school', async () => {
      const { presenter, router, alerts, ready } = make();
      ready();
      await presenter.presentForeground(data, 'Menu S2', 'Menu del 27 ottobre 2026\nPasta');
      const options = alerts.create.calls.mostRecent().args[0];
      expect(options.header).toBe('Menu S2');
      expect(options.message).toBe('Menu del 27 ottobre 2026\nPasta');
      expect(options.cssClass).toBe('push-alert');
      await options.buttons.find((button: any) => button.role !== 'cancel').handler();
      expect(router.navigate).toHaveBeenCalledOnceWith(['/canteen-menu'], { queryParams: { id: '2', menuDate: '2026-10-27', kind: 'MENU' } });
    });

    it('does not show anything for an invalid message or empty text', async () => {
      const { presenter, alerts, ready } = make();
      ready();
      await presenter.presentForeground({ ...data, kind: 'X' } as any, 'Menu', 'body');
      await presenter.presentForeground(data, '', 'body');
      await presenter.presentForeground(data, 'Menu', '  ');
      expect(alerts.create).not.toHaveBeenCalled();
    });

    it('does not show anything when the school or the preferences no longer allow it', async () => {
      const removed = make({ canteens: [school(1)] });
      removed.ready();
      await removed.presenter.presentForeground(data, 'Menu', 'body');
      const muted = make({ canteens: [school(2, false)] });
      muted.ready();
      await muted.presenter.presentForeground(data, 'Menu', 'body');
      const off = make({ notifications: false });
      off.ready();
      await off.presenter.presentForeground(data, 'Menu', 'body');
      expect(removed.alerts.create).not.toHaveBeenCalled();
      expect(muted.alerts.create).not.toHaveBeenCalled();
      expect(off.alerts.create).not.toHaveBeenCalled();
    });
  });

  describe('native event handlers', () => {
    it('routes notification payloads through the parser and ignores invalid ones', async () => {
      const { presenter, router, alerts, ready } = make();
      ready();
      await presenter.handleAction({ data: { ...data, schoolId: '1' } });
      await presenter.handleAction({ data: { schemaVersion: '9' } });
      await presenter.handleAction({});
      expect(router.navigate).toHaveBeenCalledTimes(1);
      await presenter.handleReceived({ title: 'Menu', body: 'b', data });
      await presenter.handleReceived({ title: 'Menu', body: 'b', data: { schoolId: '2' } });
      expect(alerts.create).toHaveBeenCalledTimes(1);
    });
  });
});
