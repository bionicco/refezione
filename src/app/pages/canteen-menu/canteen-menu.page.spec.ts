import { addDays, format } from 'date-fns';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { LocalCanteen } from 'src/app/models/canteen';
import { CanteenMenuPage } from './canteen-menu.page';

describe('CanteenMenuPage deep link', () => {
  const iso = (date: Date) => format(date, 'yyyy-MM-dd');
  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const tomorrow = addDays(today, 1);
  const group = (date: Date) => ({ date, events: [{ foods: ['Pasta'], canteen: {} as any }] });
  const flush = () => new Promise(resolve => setTimeout(resolve, 5));

  const make = (params: Record<string, string>, groups = [group(today), group(tomorrow)]) => {
    const query = new BehaviorSubject<Record<string, string>>(params);
    const scroll = jasmine.createSpy('scrollIntoView');
    const host = { nativeElement: { querySelector: jasmine.createSpy('querySelector').and.returnValue({ scrollIntoView: scroll }) } };
    const events = {
      getCanteens: async () => of([{ id: 1, name: 'Uno' }, { id: 2, name: 'Due' }]),
      getEvents: jasmine.createSpy('getEvents').and.callFake(() => of(groups)),
    };
    const settings = { getCanteen: jasmine.createSpy('getCanteen') };
    const page = new CanteenMenuPage(events as any, { setLocale: () => undefined } as any, { queryParams: query } as any, host as any, settings as any, {} as any);
    return { page, query, events, host, scroll, settings };
  };

  it('loads the requested school and highlights the notified date', async () => {
    const { page, scroll } = make({ id: '2', menuDate: iso(tomorrow), kind: 'MENU' });
    await page.ngOnInit();
    await flush();
    expect(page.canteen?.name).toBe('Due');
    expect(page.loading).toBeFalse();
    expect(page.isHighlighted(tomorrow)).toBeTrue();
    expect(page.isHighlighted(today)).toBeFalse();
    expect(page.notice).toBeUndefined();
    expect(scroll).toHaveBeenCalled();
  });

  it('opens the notified menu from cache when the school catalog is unavailable', async () => {
    const saved: LocalCanteen = {
      name: 'Preferita',
      notifications: true,
      canteen: {
        id: 2,
        name: 'Due',
        calendarId: 'calendar-two',
        description: '',
        city: 'Pisa',
        province: 'PI',
        separator: ',',
        reference: { name: 'Comune' },
      },
    };
    const cached = group(tomorrow);
    const { page, events, settings } = make({ id: '2', menuDate: iso(tomorrow), kind: 'MENU' });
    events.getCanteens = async () => throwError(() => new Error('Offline'));
    settings.getCanteen.and.resolveTo(saved);
    events.getEvents.and.callFake(([local]: LocalCanteen[]) =>
      of(local.canteen.id === 2 ? [cached] : []));

    await page.ngOnInit();
    await flush();

    expect(settings.getCanteen).toHaveBeenCalledOnceWith(2);
    expect(page.canteen).toEqual(saved.canteen);
    expect(page.eventGroupsFuture).toEqual([cached]);
    expect(page.isHighlighted(cached.date)).toBeTrue();
    expect(page.notice).toBeUndefined();
    expect(page.loading).toBeFalse();
  });

  it('explains a date missing from the data without throwing', async () => {
    const { page, scroll } = make({ id: '1', menuDate: iso(addDays(today, 30)), kind: 'MENU' });
    await page.ngOnInit();
    await flush();
    expect(page.canteen?.name).toBe('Uno');
    expect(page.notice).toContain('non è disponibile');
    expect(page.eventGroupsFuture.length).toBe(2);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('shows the exhausted-data state for NO_FUTURE_MENU when nothing future remains', async () => {
    const empty = make({ id: '1', menuDate: iso(today), kind: 'NO_FUTURE_MENU' }, []);
    await empty.page.ngOnInit();
    await flush();
    expect(empty.page.notice).toContain('Menu esauriti');
    const resumed = make({ id: '1', menuDate: iso(today), kind: 'NO_FUTURE_MENU' });
    await resumed.page.ngOnInit();
    await flush();
    expect(resumed.page.notice).toBeUndefined();
  });

  it('ignores malformed date and kind parameters', async () => {
    const { page } = make({ id: '1', menuDate: '2026-02-30', kind: 'x' });
    await page.ngOnInit();
    await flush();
    expect(page.highlightDate).toBeUndefined();
    expect(page.notice).toBeUndefined();
    expect(page.eventGroupsFuture.length).toBe(2);
  });

  it('handles an unknown school without loading events or throwing', async () => {
    const { page, events } = make({ id: '99' });
    await page.ngOnInit();
    await flush();
    expect(page.canteen).toBeUndefined();
    expect(page.loading).toBeFalse();
    expect(page.notice).toContain('non trovata');
    expect(events.getEvents).not.toHaveBeenCalled();
  });

  it('keeps the latest school when two links arrive close together', async () => {
    const slow = new Subject<any[]>();
    const { page, query, events } = make({ id: '1' });
    events.getEvents.and.callFake(([canteen]: any[]) => canteen.name === 'Uno' ? slow : of([group(today)]));
    await page.ngOnInit();
    await flush();
    query.next({ id: '2' });
    await flush();
    slow.next([group(tomorrow)]);
    slow.complete();
    await flush();
    expect(page.canteen?.name).toBe('Due');
    expect(page.eventGroupsFuture.length).toBe(1);
    expect(page.eventGroupsFuture[0].date).toEqual(today);
    expect(page.loading).toBeFalse();
  });
});
