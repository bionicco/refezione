import { buildLocalNotificationPlan } from './local-notification-plan';
import { CalendarEventGroup } from '../models/event';
import { Settings } from '../models/settings';

describe('buildLocalNotificationPlan', () => {
  const settings: Settings = { notifications: true, notificationsDay: 1, notificationsTimeHour: 12, notificationsTimeMinute: 10 };
  const date = new Date(2026, 9, 27);
  const events: CalendarEventGroup[] = [{ date, events: [{ foods: ['Pasta'], canteen: { name: 'Scuola', notifications: true } as any }] }];

  it('uses the selected offset and local time without mutating the menu date', () => {
    const plan = buildLocalNotificationPlan(settings, events, new Date(2026, 9, 25));
    expect(plan[0].schedule?.at).toEqual(new Date(2026, 9, 26, 12, 10, 0, 0));
    expect(date.getDate()).toBe(27);
    expect(plan[1].schedule?.at).toEqual(new Date(2026, 9, 27, 12, 10, 0, 0));
  });

  it('schedules offset zero on menu day with zero seconds and milliseconds', () => {
    const plan = buildLocalNotificationPlan({ ...settings, notificationsDay: 0 }, events, new Date(2026, 9, 25));
    expect(plan[0].schedule?.at).toEqual(new Date(2026, 9, 27, 12, 10, 0, 0));
    expect(plan[1].schedule?.at).toEqual(new Date(2026, 9, 28, 12, 10, 0, 0));
  });

  it('keeps a future final warning after the last menu alert has passed', () => {
    const plan = buildLocalNotificationPlan(settings, events, new Date(2026, 9, 26, 14));
    expect(plan.length).toBe(1);
    expect(plan[0].title).toBe('Nessun menu disponibile');
    expect(plan[0].schedule?.at).toEqual(new Date(2026, 9, 27, 12, 10));
  });

  it('omits past alerts and disabled schools', () => {
    expect(buildLocalNotificationPlan(settings, events, new Date(2026, 9, 28))).toEqual([]);
    const disabled: CalendarEventGroup[] = [{ date, events: [{ foods: ['Pasta'], canteen: { name: 'Scuola', notifications: false } as any }] }];
    expect(buildLocalNotificationPlan(settings, disabled, new Date(2026, 9, 25))).toEqual([]);
    expect(buildLocalNotificationPlan(settings, [], new Date(2026, 9, 25))).toEqual([]);
  });

  it('writes readable plain text with the dedicated icon and legacy sound', () => {
    const two: CalendarEventGroup[] = [{ date, events: [
      { foods: ['Pasta', 'Mela'], canteen: { name: 'Uno', notifications: true } as any },
      { foods: ['Riso'], canteen: { name: 'Due', notifications: true } as any },
    ] }];
    const plan = buildLocalNotificationPlan(settings, two, new Date(2026, 9, 25));
    expect(plan.length).toBe(2);
    plan.forEach(item => {
      expect(`${item.title}${item.body}${item.largeBody}`).not.toContain('*');
      expect(item.smallIcon).toBe('ic_stat_school_menu');
      expect(item.iconColor).toBe('#0fa3b1');
      expect(item.sound).toBe('android.resource://it.bionicco.refezione/raw/bubble.wav');
    });
    expect(plan.map(item => item.id)).toEqual([1, 3]);
    expect(plan[0].body).toBe(`giorno ${date.toLocaleDateString()}`);
    expect(plan[0].largeBody).toBe('Uno\nPasta\nMela\n\nDue\nRiso');
  });
});
