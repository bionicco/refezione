import { firstValueFrom, of, throwError } from 'rxjs';
import { EventsService } from './events.service';
import { CalendarEventRaw } from '../models/event';
import { LocalCanteen } from '../models/canteen';

describe('EventsService cache', () => {
  it('returns a valid cached menu when the calendar request fails with HTTP 502', async () => {
    const canteen: LocalCanteen = {
      name: 'Scuola Verdi', color: '#7eb0d5', notifications: true,
      canteen: { id: 7, name: 'Menu', calendarId: 'calendar', description: '', city: 'Roma', province: 'RM', separator: ';', reference: { name: 'Comune' } },
    };
    const cached: CalendarEventRaw[] = [{
      summary: 'Pasta; Frutta', organizer: { displayName: 'Comune' }, start: { date: '2026-10-27' }, end: { date: '2026-10-28' },
      canteen, recurrence: [], status: 'confirmed',
    }];
    const store = new Map<string, unknown>([['cached-7', JSON.parse(JSON.stringify(cached))]]);
    const settings = {
      updatedCanteens: { subscribe: () => undefined },
      getMyCanteens: async () => [canteen],
      updateLocalCanteensValues: async () => undefined,
      getCacheResult: async () => JSON.parse(JSON.stringify(store.get('cached-7'))),
      saveCacheResult: async (_: LocalCanteen, data: CalendarEventRaw[]) => { store.set('cached-7', JSON.parse(JSON.stringify(data))); },
    };
    const http = { get: (url: string) => url.includes('?') ? throwError(() => ({ status: 502 })) : of([]) };
    const service = new EventsService(http as any, settings as any);
    const groups = await firstValueFrom(service.getEvents([canteen]));
    expect(groups.length).toBe(1);
    expect(groups[0].events[0].foods).toEqual(['Pasta', 'Frutta']);
    expect(groups[0].events[0].canteen.name).toBe('Scuola Verdi');
    expect((store.get('cached-7') as CalendarEventRaw[])[0].summary).toBe('Pasta; Frutta');
  });
});

describe('EventsService recurring all-day menus', () => {
  const school = (id: number): LocalCanteen => ({
    name: `School ${id}`, notifications: true,
    canteen: { id, name: 'Menu', calendarId: `calendar-${id}`, description: '', city: 'Roma', province: 'RM', separator: ';', reference: { name: 'Comune' } },
  });
  const a = school(1);
  const b = school(2);
  let service: EventsService;
  beforeEach(() => {
    service = new EventsService({ get: () => of([]) } as any, {
      updatedCanteens: { subscribe: () => undefined }, getMyCanteens: async () => [], updateLocalCanteensValues: () => undefined,
    } as any);
  });
  const event = (id: string, day: string, summary: string, canteen = a, recurrence: string[] = []): CalendarEventRaw => ({
    id, summary, canteen, organizer: { displayName: 'Comune' }, start: { date: day },
    end: { date: day }, recurrence, status: 'confirmed',
  });
  const menus = (items: CalendarEventRaw[]) => service.normalizeEvents(items, [a, b]).map(group => ({
    day: `${group.date.getFullYear()}-${String(group.date.getMonth() + 1).padStart(2, '0')}-${String(group.date.getDate()).padStart(2, '0')}`,
    foods: group.events.map(item => item.foods[0]).sort(),
  }));

  it('replaces the real-shape 27 October occurrence across DST and keeps independent same-day menus', () => {
    const master = event('series-a', '2026-09-22', 'Old menu', a, ['RRULE:FREQ=WEEKLY;UNTIL=20261101T225959Z;INTERVAL=5']);
    const changed = { ...event('series-a_20261027', '2026-10-27', 'New menu'), recurringEventId: 'series-a', originalStartTime: { date: '2026-10-27' } };
    const other = event('ordinary', '2026-10-27', 'Other menu', b);
    const input = [changed, other, master];
    const before = JSON.stringify(input);
    expect(menus(input)).toEqual([
      { day: '2026-09-22', foods: ['Old menu'] },
      { day: '2026-10-27', foods: ['New menu', 'Other menu'] },
    ]);
    expect(menus([...input].reverse())).toEqual(menus(input));
    expect(JSON.stringify(input)).toBe(before);
  });

  it('moves one occurrence and preserves the neighboring repetition and destination event', () => {
    const master = event('series-a', '2026-10-26', 'Old menu', a, ['RRULE:FREQ=DAILY;COUNT=3']);
    const moved = { ...event('moved', '2026-10-29', 'Moved menu'), recurringEventId: 'series-a', originalStartTime: { date: '2026-10-27' } };
    expect(menus([master, moved, event('ordinary', '2026-10-29', 'Independent menu')])).toEqual([
      { day: '2026-10-26', foods: ['Old menu'] },
      { day: '2026-10-28', foods: ['Old menu'] },
      { day: '2026-10-29', foods: ['Independent menu', 'Moved menu'] },
    ]);
  });

  it('cancels only the matching series in the matching school', () => {
    const aMaster = event('series-a', '2026-10-26', 'A menu', a, ['RRULE:FREQ=DAILY;COUNT=2']);
    const bMaster = event('series-a', '2026-10-26', 'B menu', b, ['RRULE:FREQ=DAILY;COUNT=2']);
    const otherSeries = event('series-c', '2026-10-27', 'C menu', a);
    const ordinary = event('ordinary', '2026-10-27', 'One-off menu', a);
    const cancelled = { ...event('cancelled-instance', '2026-10-27', '', a), start: undefined, status: 'cancelled', recurringEventId: 'series-a', originalStartTime: { date: '2026-10-27' } };
    const cancelledMaster = { ...event('cancelled-master', '2026-10-27', 'Hidden menu', a), status: 'cancelled' };
    expect(menus([cancelled, aMaster, bMaster, otherSeries, ordinary, cancelledMaster])).toEqual([
      { day: '2026-10-26', foods: ['A menu', 'B menu'] },
      { day: '2026-10-27', foods: ['B menu', 'C menu', 'One-off menu'] },
    ]);
  });

  it('keeps date exclusions when EXDATE precedes RRULE in a calendar recurrence', () => {
    const master = event('series-a', '2026-12-07', 'Daily menu', a, [
      'EXDATE;VALUE=DATE:20261208',
      'RRULE:FREQ=DAILY;COUNT=3',
    ]);
    expect(menus([master])).toEqual([
      { day: '2026-12-07', foods: ['Daily menu'] },
      { day: '2026-12-09', foods: ['Daily menu'] },
    ]);
  });

  it('caps an unbounded RRULE without changing its EXDATE', () => {
    const master = event('series-a', '2026-12-01', 'Daily menu', a, [
      'EXDATE;VALUE=DATE:20261202',
      'RRULE:FREQ=DAILY',
    ]);
    const dates = menus([master]).map(menu => menu.day);
    expect(dates).toEqual([
      '2026-12-01', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06',
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10',
    ]);
  });
});
