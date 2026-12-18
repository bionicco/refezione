import { fakeAsync, flushMicrotasks } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { AppInfo } from '@capacitor/app';
import { AppWeb } from '@capacitor/app/dist/esm/web';
import release from '../../../release.json';
import { Tab2Page } from './tab2.page';
import { Subject } from 'rxjs';

describe('notification time settings', () => {
  it('keeps the previous time visible until one of the half-hour choices is selected', () => {
    const saved: any[] = [];
    const page = new Tab2Page({ updateSettings: async (value: any) => { saved.push({ ...value }); } } as any, {} as any);
    page.settings = { notifications: true, notificationsDay: 1, notificationsTimeHour: 12, notificationsTimeMinute: 10 };
    expect(page.selectedTime).toBe(730);
    expect(page.hasLegacyTime).toBeTrue();
    page.changeTime({ detail: { value: 750 } });
    expect(saved).toEqual([{ notifications: true, notificationsDay: 1, notificationsTimeHour: 12, notificationsTimeMinute: 30 }]);
    expect(page.hasLegacyTime).toBeFalse();
  });

  it('uses a newly confirmed time when another setting changes on an already-open page', async () => {
    const updatedSettings = new Subject<any>();
    const updatedCanteens = new Subject<any>();
    const saved: any[] = [];
    const original = { notifications: true, notificationsDay: 0, notificationsTimeHour: 12, notificationsTimeMinute: 10 };
    const settings = { getMyCanteens: async () => [], getSettings: async () => original,
      updatedSettings, updatedCanteens, updateSettings: async (value: any) => { saved.push({ ...value }); } };
    const page = new Tab2Page(settings as any, {} as any);
    await page.ngOnInit();
    updatedSettings.next({ ...original, notificationsTimeMinute: 30 });
    page.changeNotificationDay({ detail: { value: 1 } });
    expect(saved).toEqual([{ notifications: true, notificationsDay: 1, notificationsTimeHour: 12, notificationsTimeMinute: 30 }]);
    page.ngOnDestroy();
  });
});

describe('settings app version', () => {
  const settings = { notifications: true, notificationsDay: 0, notificationsTimeHour: 12, notificationsTimeMinute: 0 };
  const nativeInfo: AppInfo = { name: 'Refezione', id: 'test.app', build: '52', version: '2.3.4' };
  let page: Tab2Page;
  let getInfo: jasmine.Spy;
  let isNativePlatform: jasmine.Spy;

  beforeEach(() => {
    isNativePlatform = spyOn(Capacitor, 'isNativePlatform').and.returnValue(false);
    getInfo = spyOn(AppWeb.prototype, 'getInfo');
    page = new Tab2Page({
      getMyCanteens: async () => [],
      getSettings: async () => settings,
      updatedSettings: new Subject(),
      updatedCanteens: new Subject(),
    } as any, {} as any);
  });

  afterEach(() => page.ngOnDestroy());

  it('uses the release version on the web without calling the native bridge', async () => {
    await page.ngOnInit();
    expect(page.version).toBe(release.version);
    expect(getInfo).not.toHaveBeenCalled();
  });

  it('loads settings while the native version is pending, then uses the installed app version', fakeAsync(() => {
    isNativePlatform.and.returnValue(true);
    let resolveInfo!: (info: AppInfo) => void;
    getInfo.and.returnValue(new Promise<AppInfo>(resolve => { resolveInfo = resolve; }));

    void page.ngOnInit();
    flushMicrotasks();
    expect(page.settings).toEqual(settings);
    expect(page.version).toBeUndefined();

    resolveInfo(nativeInfo);
    flushMicrotasks();
    expect(page.version).toBe(nativeInfo.version);
  }));

  it('marks the native version unavailable when the bridge returns no version', fakeAsync(() => {
    isNativePlatform.and.returnValue(true);
    getInfo.and.resolveTo({ ...nativeInfo, version: ' ' });

    void page.ngOnInit();
    flushMicrotasks();
    expect(page.version).toBeNull();
  }));

  it('marks the native version unavailable when the bridge fails', fakeAsync(() => {
    isNativePlatform.and.returnValue(true);
    getInfo.and.rejectWith(new Error('Bridge unavailable'));

    void page.ngOnInit();
    flushMicrotasks();
    expect(page.version).toBeNull();
  }));
});
