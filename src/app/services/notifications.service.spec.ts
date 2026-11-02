import { Subject, of, from, EMPTY, throwError, lastValueFrom } from 'rxjs';
import { LocalNotificationsService } from './local-notifications.service';
import { Settings } from '../models/settings';
import { CalendarEventGroup } from '../models/event';
import { EventsService } from './events.service';
import { SettingsService } from './settings.service';

describe('LocalNotificationsService', () => {
  const settings: Settings = { notifications: true, notificationsDay: 1, notificationsTimeHour: 12, notificationsTimeMinute: 10 };
  const menuDate = new Date(2026, 9, 27);
  const events: CalendarEventGroup[] = [{ date: menuDate, events: [{ foods: ['Pasta'], canteen: { name: 'Scuola', notifications: true } as any }] }];
  let service: LocalNotificationsService;
  let order: string[];
  let schedule: jasmine.Spy;
  let checkPermissions: jasmine.Spy;
  let requestPermissions: jasmine.Spy;
  let plugin: any;

  beforeEach(() => {
    order = [];
    schedule = jasmine.createSpy('schedule').and.callFake(async () => { order.push('schedule'); return { notifications: [] }; });
    checkPermissions = jasmine.createSpy('checkPermissions').and.resolveTo({ display: 'granted' });
    requestPermissions = jasmine.createSpy('requestPermissions').and.resolveTo({ display: 'granted' });
    plugin = {
      schedule,
      getPending: jasmine.createSpy('getPending').and.callFake(async () => { order.push('getPending'); return { notifications: [{ id: 9, title: 'Old', body: 'Old' }] }; }),
      cancel: jasmine.createSpy('cancel').and.callFake(async () => { order.push('cancel:done'); }),
      checkPermissions,
      requestPermissions,
    };
    service = new LocalNotificationsService(
      { updatedSettings: new Subject<Settings>(), getSettings: async () => settings, getMyCanteens: async () => [] } as any,
      { events: new Subject<CalendarEventGroup[]>(), getEvents: () => of(events) } as any
    );
    (service as any).localNotifications = plugin;
    (service as any).isNative = true;
    (service as any).now = () => new Date(2026, 9, 26, 9);
  });

  it('awaits cancellation before scheduling', async () => {
    let release!: () => void;
    const cancelling = new Promise<void>(resolve => { release = resolve; });
    plugin.cancel.and.callFake(async () => { await cancelling; order.push('cancel:done'); });
    const work = service.setNotifications({ ...settings, notificationsDay: 0 }, events);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(order).toEqual(['getPending']);
    expect(schedule).not.toHaveBeenCalled();
    release();
    await work;
    expect(order).toEqual(['getPending', 'cancel:done', 'schedule']);
  });

  it('does not schedule when display permission is denied', async () => {
    checkPermissions.and.resolveTo({ display: 'denied' });
    await expectAsync(service.setNotifications(settings, events)).toBeRejectedWithError('Local notification permission denied');
    await expectAsync(service.setNotifications(settings, events)).toBeRejectedWithError('Local notification permission denied');
    expect(requestPermissions).not.toHaveBeenCalled();
    expect(plugin.cancel).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });

  it('requests local permission once when it is still promptable and an alarm exists', async () => {
    checkPermissions.and.resolveTo({ display: 'prompt' });
    await service.setNotifications(settings, events);
    expect(requestPermissions).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it('skips empty native cancellations and still schedules new alarms', async () => {
    plugin.getPending.and.resolveTo({ notifications: [] });
    plugin.cancel.and.rejectWith(new Error('Must provide a notifications array as the notifications option.'));

    await expectAsync(service.cancelPending()).toBeResolved();
    await expectAsync(service.setNotifications({ ...settings, notificationsDay: 0 }, events)).toBeResolved();

    expect(plugin.cancel).not.toHaveBeenCalled();
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it('does not schedule when global notifications are off', async () => {
    await service.setNotifications({ ...settings, notifications: false }, events);
    expect(schedule).not.toHaveBeenCalled();
  });

  it('clears pending alarms when enabled settings have no selected schools', async () => {
    service = new LocalNotificationsService(
      { updatedSettings: new Subject<Settings>(), getSettings: async () => settings, getMyCanteens: async () => [] } as any,
      { events: new Subject<CalendarEventGroup[]>(), getEvents: () => EMPTY } as any
    );
    (service as any).localNotifications = plugin;
    (service as any).isNative = true;
    (service as any).now = () => new Date(2026, 9, 26, 9);

    await expectAsync(service.setNotifications(settings)).toBeResolved();
    expect(order).toEqual(['getPending', 'cancel:done']);
    expect(schedule).not.toHaveBeenCalled();
    expect(checkPermissions).not.toHaveBeenCalled();
  });

  it('schedules the menu at local time without mutating the menu date', async () => {
    await service.setNotifications({ ...settings, notificationsDay: 0 }, events);
    const plan = schedule.calls.mostRecent().args[0].notifications;
    expect(plan[0].schedule?.at).toEqual(new Date(2026, 9, 27, 12, 10, 0, 0));
    expect(menuDate.getDate()).toBe(27);
  });

  it('does not let an older slow event fetch cancel a newer setting', async () => {
    let release!: (value: CalendarEventGroup[]) => void;
    const slowEvents = new Promise<CalendarEventGroup[]>(resolve => { release = resolve; });
    service = new LocalNotificationsService(
      { updatedSettings: new Subject<Settings>(), getSettings: async () => settings, getMyCanteens: async () => [] } as any,
      { events: new Subject<CalendarEventGroup[]>(), getEvents: () => from(slowEvents) } as any
    );
    (service as any).localNotifications = plugin;
    (service as any).isNative = true;
    (service as any).now = () => new Date(2026, 9, 26, 9);
    const old = service.setNotifications(settings);
    await new Promise(resolve => setTimeout(resolve, 0));
    const newer = service.setNotifications({ ...settings, notifications: false }, events);
    await newer;
    const before = order.slice();
    release(events);
    await old;
    expect(order).toEqual(before);
    expect(schedule).not.toHaveBeenCalled();
  });

  it('waits for an in-flight schedule then replaces it with the latest request', async () => {
    let release!: () => void;
    const firstSchedule = new Promise<void>(resolve => { release = resolve; });
    schedule.and.callFake(async () => {
      order.push('schedule');
      if (schedule.calls.count() === 1) await firstSchedule;
      return { notifications: [] };
    });
    const old = service.setNotifications({ ...settings, notificationsDay: 0 }, events);
    await new Promise(resolve => setTimeout(resolve, 0));
    const newer = service.setNotifications({ ...settings, notificationsDay: 0, notificationsTimeMinute: 11 }, events);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(order).toEqual(['getPending', 'cancel:done', 'schedule']);
    release();
    await Promise.all([old, newer]);
    expect(order).toEqual(['getPending', 'cancel:done', 'schedule', 'getPending', 'cancel:done', 'schedule']);
    expect(schedule.calls.mostRecent().args[0].notifications[0].schedule.at).toEqual(new Date(2026, 9, 27, 12, 11));
  });

  it('cancelPending awaits cancellation and invalidates an older event fetch', async () => {
    let releaseEvents!: (value: CalendarEventGroup[]) => void;
    let releaseCancel!: () => void;
    const slowEvents = new Promise<CalendarEventGroup[]>(resolve => { releaseEvents = resolve; });
    const slowCancel = new Promise<void>(resolve => { releaseCancel = resolve; });
    plugin.cancel.and.callFake(async () => { await slowCancel; order.push('cancel:done'); });
    service = new LocalNotificationsService(
      { updatedSettings: new Subject<Settings>(), getMyCanteens: async () => [] } as any,
      { events: new Subject<CalendarEventGroup[]>(), getEvents: () => from(slowEvents) } as any
    );
    (service as any).localNotifications = plugin;
    (service as any).isNative = true;
    (service as any).now = () => new Date(2026, 9, 26, 9);
    const old = service.setNotifications(settings);
    await new Promise(resolve => setTimeout(resolve, 0));
    const cancel = service.cancelPending();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(order).toEqual(['getPending']);
    releaseEvents(events);
    releaseCancel();
    await Promise.all([old, cancel]);
    expect(order).toEqual(['getPending', 'cancel:done']);
    expect(schedule).not.toHaveBeenCalled();
  });

  it('captures supplied events before waiting for settings', async () => {
    let release!: (value: Settings) => void;
    const slowSettings = new Promise<Settings>(resolve => { release = resolve; });
    service = new LocalNotificationsService(
      { updatedSettings: new Subject<Settings>(), getSettings: () => slowSettings } as any,
      { events: new Subject<CalendarEventGroup[]>() } as any
    );
    (service as any).localNotifications = plugin;
    (service as any).isNative = true;
    (service as any).now = () => new Date(2026, 9, 26, 9);
    const supplied: CalendarEventGroup[] = [{ date: new Date(2026, 9, 27), events: [{ foods: ['Pasta'], canteen: { name: 'Scuola', notifications: true } as any }] }];
    const work = service.setNotifications(undefined, supplied);
    supplied[0].date.setDate(28);
    supplied[0].events[0].foods[0] = 'Risotto';
    supplied[0].events[0].canteen.name = 'Changed';
    supplied[0].events[0].canteen.notifications = false;
    release({ ...settings, notificationsDay: 0 });
    await work;
    const plan = schedule.calls.mostRecent().args[0].notifications;
    expect(plan[0].schedule?.at).toEqual(new Date(2026, 9, 27, 12, 10));
    expect(plan[0].largeBody).toContain('**Scuola**\nPasta');
  });

  it('clears pending alarms immediately when switched off even if event fetch would stall', async () => {
    service = new LocalNotificationsService(
      { updatedSettings: new Subject<Settings>(), getMyCanteens: async () => [] } as any,
      { events: new Subject<CalendarEventGroup[]>(), getEvents: () => { throw new Error('fetch should not run'); } } as any
    );
    (service as any).localNotifications = plugin;
    (service as any).isNative = true;
    (service as any).now = () => new Date(2026, 9, 26, 9);
    await service.setNotifications({ ...settings, notifications: false });
    expect(order).toEqual(['getPending', 'cancel:done']);
  });
  it('keeps pending alarms untouched while paused', async () => {
    service.pause();
    await service.setNotifications(settings, events);
    expect(order).toEqual([]);
  });

  it('refuses migration restore when a selected school has no cached menu', async () => {
    const school = { name: 'Scuola', notifications: true, canteen: { id: 1 } } as any;
    const local = new LocalNotificationsService(
      { getSettings: async () => settings, getMyCanteens: async () => [school], getCachedResultOrNull: async () => null } as any,
      { normalizeEvents: () => [] } as any
    );
    await expectAsync(local.prepareRestore({ settings, canteens: [school] })).toBeRejected();
  });

  it('restores cached menu alarms with current school preferences', async () => {
    const school = { name: 'Scuola attuale', notifications: true, canteen: { id: 1, separator: ',' } } as any;
    const staleSchool = { ...school, name: 'Vecchio nome', notifications: false };
    const raw = [{ summary: 'Pasta', start: { date: '2026-10-27' }, canteen: staleSchool, recurrence: [], status: 'confirmed' }];
    const local = new LocalNotificationsService(
      { getCachedResultOrNull: async () => raw } as any,
      { normalizeEvents: EventsService.prototype.normalizeEvents } as any,
    );
    (local as any).localNotifications = plugin;
    (local as any).isNative = true;
    (local as any).now = () => new Date(2026, 9, 26, 9);
    const restore = await local.prepareRestore({ settings: { ...settings, notificationsDay: 0 }, canteens: [school] });
    await restore();
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(schedule.calls.mostRecent().args[0].notifications[0].largeBody).toContain('Scuola attuale');
  });
});

describe('local alarms with an unavailable calendar', () => {
  const settings: Settings = { notifications: true, notificationsDay: 0, notificationsTimeHour: 12, notificationsTimeMinute: 0 };
  const school = { name: 'Scuola Verdi', notifications: true, canteen: {
    id: 7, name: 'Menu', calendarId: 'calendar', description: '', city: 'Roma', province: 'RM', separator: ';', reference: { name: 'Comune' },
  } } as any;

  const setup = (cached?: unknown, enabled = true) => {
    const selected = { ...school, notifications: enabled };
    const saved = new Map<string, unknown>([['myCanteens', [selected]]]);
    if (cached !== undefined) saved.set('cached-7', cached);
    const storage = {
      create: async () => storage,
      get: async (key: string) => saved.has(key) ? saved.get(key) : null,
      set: async (key: string, value: unknown) => { saved.set(key, value); },
    };
    const settingsService = new SettingsService(storage as any, {} as any, {} as any);
    const http = { get: (url: string) => url.includes('?') ? throwError(() => new Error('offline')) : of([]) };
    const eventsService = new EventsService(http as any, settingsService);
    const local = new LocalNotificationsService(settingsService, eventsService);
    const plugin = {
      getPending: jasmine.createSpy('getPending').and.resolveTo({ notifications: [{ id: 9, title: 'Old', body: 'Old' }] }),
      cancel: jasmine.createSpy('cancel').and.resolveTo(),
      schedule: jasmine.createSpy('schedule').and.resolveTo(),
      checkPermissions: jasmine.createSpy('checkPermissions').and.resolveTo({ display: 'granted' }),
    };
    (local as any).localNotifications = plugin;
    (local as any).isNative = true;
    return { local, plugin, eventsService };
  };

  it('preserves existing alarms when HTTP fails and no cache exists', async () => {
    const { local, plugin } = setup();
    await expectAsync(local.setNotifications(settings)).toBeRejectedWithError('Cached menu unavailable');
    expect(plugin.cancel).not.toHaveBeenCalled();
    expect(plugin.schedule).not.toHaveBeenCalled();
  });

  it('keeps the existing empty fallback for ordinary calendar reads', async () => {
    const { eventsService } = setup();
    expect(await lastValueFrom(eventsService.getEvents([school]))).toEqual([]);
  });

  it('treats a stored empty cache as a known empty result', async () => {
    const { local, plugin } = setup([]);
    await local.setNotifications(settings);
    expect(plugin.cancel).toHaveBeenCalledTimes(1);
  });

  it('clears alarms when the only school was deliberately disabled', async () => {
    const { local, plugin } = setup(undefined, false);
    await local.setNotifications(settings);
    expect(plugin.cancel).toHaveBeenCalledTimes(1);
  });
});
