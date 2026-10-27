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
