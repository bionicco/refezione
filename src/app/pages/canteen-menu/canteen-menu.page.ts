
import { DateFnsConfigurationService } from 'ngx-date-fns';
import { LocalCanteen, RemoteCanteen } from 'src/app/models/canteen';
import { EventsService } from 'src/app/services/events.service';
import { SettingsService } from 'src/app/services/settings.service';

import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { isRealDate } from 'src/app/notifications/notification-presentation';
import { CalendarEventGroup } from 'src/app/models/event';
import { IonContent } from '@ionic/angular';

import { format, isAfter, isToday } from 'date-fns';

import { it } from 'date-fns/locale';
import { ActivatedRoute } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { Browser } from '@capacitor/browser';
import { CanteenReportService } from 'src/app/canteen-report/canteen-report.service';


@Component({
  selector: 'app-canteen-menu',
  templateUrl: './canteen-menu.page.html',
  styleUrls: ['./canteen-menu.page.scss'],
  standalone: false
})
export class CanteenMenuPage implements OnInit {


  public eventGroupsPast: CalendarEventGroup[] = [];
  public eventGroupsFuture: CalendarEventGroup[] = [];

  public canteen?: RemoteCanteen;

  canteenId = 0;

  loading = true;

  /** Menu date (yyyy-MM-dd) to highlight when opened from a notification. */
  highlightDate?: string;

  notice?: string;

  private loadSequence = 0;


  dateFormat = 'yyyy/MM/dd';

  dfnsOptions = {
    locale: it,
    addSuffix: true
  };


  @ViewChild('today') todayElement!: ElementRef;


  @ViewChild(IonContent) content!: IonContent;


  constructor(
    private eventsService: EventsService,
    public config: DateFnsConfigurationService,
    public activatedRoute: ActivatedRoute,
    private host: ElementRef<HTMLElement>,
    private settingsService: SettingsService,
    public canteenReports: CanteenReportService
  ) {

    this.config.setLocale(it);
  }


  async ngOnInit() {
    this.loading = true;

    this.activatedRoute.queryParams.subscribe(async (params) => {
      // A newer link must win over a slower load of the previous one.
      const sequence = ++this.loadSequence;
      const stale = () => sequence !== this.loadSequence;
      this.loading = true;
      this.canteenId = Number(params['id']);
      this.highlightDate = isRealDate(params['menuDate']) ? params['menuDate'] : undefined;
      const kind = params['kind'] === 'NO_FUTURE_MENU' ? params['kind'] : undefined;
      this.notice = undefined;
      this.canteen = undefined;
      this.eventGroupsPast = [];
      this.eventGroupsFuture = [];
      try {
        const canteen = await this.loadCanteen(this.canteenId);
        if (stale()) return;
        this.canteen = canteen;
        if (!canteen) {
          this.notice = 'Mensa non trovata.';
        } else {
          await this.loadEvents(stale);
          if (stale()) return;
          this.notice = this.buildNotice(kind);
        }
      } catch (error) {
        if (stale()) return;
        this.notice = 'Impossibile caricare i menu. Riprovare più tardi.';
      }
      this.loading = false;
      if (this.highlightDate && !this.notice) {
        setTimeout(() => this.host.nativeElement.querySelector('.highlight')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      }
    });

    // this.toggleToday();

  }

  private async loadCanteen(canteenId: number): Promise<RemoteCanteen | undefined> {
    try {
      const data = await lastValueFrom(await this.eventsService.getCanteens());
      return data?.find(canteen => canteen.id === canteenId);
    } catch (error) {
      const saved = await this.settingsService.getCanteen(canteenId);
      if (!saved) throw error;
      return saved.canteen;
    }
  }

  async loadEvents(stale: () => boolean = () => false) {
    const localCantine: LocalCanteen = {
      name: this.canteen!.name,
      canteen: this.canteen!,
      notifications: false
    };

    const data = await lastValueFrom(this.eventsService.getEvents([localCantine!]));
    if (stale()) return;
    this.eventGroupsPast = data.filter((x) => !isAfter(x.date, new Date()) && !isToday(x.date));
    if (this.eventGroupsPast.length > 2) {
      this.eventGroupsPast = this.eventGroupsPast.slice(this.eventGroupsPast.length - 2);
    }
    this.eventGroupsFuture = data.filter((x) => isAfter(x.date, new Date()) || isToday(x.date));
    // this.eventGroups = data;


  }

  // toggleToday() {
  //   setTimeout(() => {
  //     if (this.todayElement) {
  //       console.log("------- ~ CanteenMenuPage ~ setTimeout ~ this.todayElement:", this.todayElement);
  //       this.todayElement.nativeElement.scrollIntoView({ behavior: 'smooth' });
  //     }
  //   }, 500);

  // };

  isHighlighted(date: Date): boolean {
    return !!this.highlightDate && format(date, 'yyyy-MM-dd') === this.highlightDate;
  }

  private buildNotice(kind?: string): string | undefined {
    if (kind === 'NO_FUTURE_MENU' && !this.eventGroupsFuture.length) {
      return 'Menu esauriti: al momento non risultano menu per i prossimi giorni. Le notifiche riprenderanno quando verranno pubblicati nuovi menu.';
    }
    if (this.highlightDate && kind !== 'NO_FUTURE_MENU' &&
        ![...this.eventGroupsPast, ...this.eventGroupsFuture].some(group => this.isHighlighted(group.date))) {
      const [year, month, day] = this.highlightDate.split('-');
      return `Il menu del ${day}/${month}/${year} non è disponibile nei dati attuali.`;
    }
    return undefined;
  }

  isToday(date: Date): boolean {
    return isToday(date);
  }

  async addToCalendar() {
    if (this.canteen?.sharing) {
      await Browser.open({ url: this.canteen.sharing });

    }
  }

}
