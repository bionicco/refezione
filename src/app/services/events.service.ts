import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, Subject, catchError, forkJoin, from, map } from 'rxjs';
import { CalendarEventGroup, CalendarEventRaw } from '../models/event';
import { LocalCanteen, RemoteCanteen } from '../models/canteen';
import { add } from 'date-fns';
import { SettingsService } from './settings.service';
import { rrulestr } from 'rrule';

const baseUrl = 'https://refezione-be.vercel.app/api';
const defaultAddDays = -7;

const MAX_RECURRENCE = 10;

@Injectable({
  providedIn: 'root'
})
export class EventsService {

  canteens: RemoteCanteen[] = [];

  events: Subject<CalendarEventGroup[]> = new Subject();

  constructor(
    private http: HttpClient,
    private settingsService: SettingsService
  ) {
    this.getCanteens().then(got => {
      got.subscribe((data) => {
        this.canteens = data;
      });
    });

    this.settingsService.updatedCanteens.subscribe((data) => {
      this.updateEvents();
    });
  }

  async getCanteens(): Promise<Observable<RemoteCanteen[]>> {
    await this.settingsService.ready;
    const myCatines = await this.settingsService.getMyCanteens();
    return this.http.get<any>(`${baseUrl}/refezione`).pipe(map((res) => {
      res.forEach((canteen: RemoteCanteen) => {
        canteen.isAdded = myCatines.find((c) => c.canteen.id === canteen.id) ? true : false;
      });
      this.settingsService.updateLocalCanteensValues(res);
      return res
    }));
  }

  updateEvents() {
    this.settingsService.getMyCanteens().then((canteens) => {
      if (canteens.length === 0) {
        this.events.next([]);
        return;
      }
      this.getEvents(canteens).subscribe((data) => {
        this.events.next(data);
      });
    });
  }


  // Native alarm refresh requires a real fetch or an existing cache. The UI
  // keeps its historical empty fallback when the calendar is unavailable.
  getEvents(canteens: LocalCanteen[], options: { requireCacheOnFailure?: boolean } = {}): Observable<CalendarEventGroup[]> {
    return forkJoin(
      canteens.map(c =>           // <-- `Array#map` function
        this.downloadOrCached(c, options.requireCacheOnFailure)
      )).pipe(map((items: CalendarEventRaw[][]) => {
        return this.normalizeEvents(items.reduce((acc, val) => acc.concat(val), []), canteens);
      }));
  }

  downloadOrCached(canteen: LocalCanteen, requireCacheOnFailure = false): Observable<CalendarEventRaw[]> {
    const date = add(new Date().setHours(0, 0, 0, 0), { days: defaultAddDays });
    return this.http.get<any>(`${baseUrl}/refezione?id=${canteen.canteen.id}&date=${date.toISOString()}`).pipe(
      catchError(() => {
        return from(requireCacheOnFailure
          ? this.settingsService.getCachedResultOrNull(canteen).then(cached => {
              if (cached == null) throw new Error('Cached menu unavailable');
              return cached;
            })
          : this.settingsService.getCacheResult(canteen));
      }),
      map((res) => {
        const items: CalendarEventRaw[] = res.data?.items || res;
        const r: CalendarEventRaw[] = items.map((item: CalendarEventRaw) => {
          item.canteen = canteen;
          return item;
        })
        this.settingsService.saveCacheResult(canteen, r)
        return r;
      }
      ))
  }

  normalizeEvents(events: CalendarEventRaw[], canteens: LocalCanteen[]): CalendarEventGroup[] {
    const groups: CalendarEventGroup[] = [];
    const occurrenceKey = (event: CalendarEventRaw, date: string) =>
      `${event.canteen.canteen.id}|${event.recurringEventId || event.id}|${date}`;
    const exceptions = new Set(events.filter(event => event.recurringEventId && event.originalStartTime?.date)
      .map(event => occurrenceKey(event, event.originalStartTime!.date)));
    const localDate = (day: string) => {
      const [year, month, date] = day.split('-').map(Number);
      return new Date(year, month - 1, date);
    };
    events.forEach((event) => {
      if (event.status === 'cancelled' || !event.start?.date || !event.summary) {
        return;
      }
      let days = [event.start.date];
      if (event.recurrence?.length) {
        const recurrence = event.recurrence.map(line =>
          /^RRULE:/i.test(line) && !/(?:^|;)(COUNT|UNTIL)=/i.test(line)
            ? `${line};COUNT=${MAX_RECURRENCE}`
            : line);
        const stringRule = `DTSTART:${event.start.date.replace(/-/g, '')}T000000Z\n${recurrence.join('\n')}`;
        const rule = rrulestr(stringRule, { forceset: true });
        days = rule.all().map(d =>
          `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`);
      }
      days.forEach((day) => {
        if (event.id && !event.recurringEventId && exceptions.has(occurrenceKey(event, day))) {
          return;
        }
        const date = localDate(day);
        const group = groups.find((g) => g.date.getTime() === date.getTime());
        if (group) {
          group.events.push({
            foods: event.summary.split(event.canteen.canteen.separator).map(s => s.trim()),
            canteen: event.canteen,
          });
        } else {
          groups.push({
            date,
            events: [{
              foods: event.summary.split(event.canteen.canteen.separator).map(s => s.trim()),
              canteen: event.canteen,
            }],
          });
        }
      })
    }

    );
    return groups.sort((a, b) => a.date.getTime() - b.date.getTime());
  }
}
