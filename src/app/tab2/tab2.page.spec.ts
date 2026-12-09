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
