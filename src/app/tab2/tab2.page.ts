import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { LocalCanteen } from '../models/canteen';
import { SettingsService } from '../services/settings.service';
import { Settings } from '../models/settings';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import release from '../../../release.json';
import { NotificationsService } from '../services/notifications.service';
import { isHalfHour } from '../notifications/half-hour';

@Component({
  selector: 'app-tab2',
  templateUrl: 'tab2.page.html',
  styleUrls: ['tab2.page.scss'],
  standalone: false
})
export class Tab2Page implements OnInit, OnDestroy {

  settings: Settings = {} as Settings;

  hours = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];

  times = this.hours.flatMap(hour => [hour * 60, hour * 60 + 30]);

  get selectedTime(): number { return this.settings.notificationsTimeHour * 60 + this.settings.notificationsTimeMinute; }
  get hasLegacyTime(): boolean {
    return Number.isInteger(this.settings.notificationsTimeHour) &&
      Number.isInteger(this.settings.notificationsTimeMinute) && !isHalfHour(this.settings.notificationsTimeMinute);
  }
  formatTime(totalMinutes: number): string {
    return `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
  }

  myCanteens: LocalCanteen[] = [];

  version: string | null | undefined;
  readonly isAndroid = Capacitor.getPlatform() === 'android';
  private readonly subscriptions = new Subscription();

  constructor(
    private settingsService: SettingsService,
    public notificationsService: NotificationsService,
  ) {

  }

  async ngOnInit() {
    if (Capacitor.isNativePlatform()) {
      void App.getInfo().then(({ version }) => {
        this.version = version?.trim() || null;
      }).catch(() => {
        this.version = null;
      });
    } else {
      this.version = release.version;
    }
    this.settingsService.getMyCanteens().then((data) => {
      this.myCanteens = data;
    });

    this.subscriptions.add(this.settingsService.updatedCanteens.subscribe((data) => {
      this.myCanteens = data;
    }));

    this.settings = await this.settingsService.getSettings();
    this.subscriptions.add(this.settingsService.updatedSettings.subscribe(data => { this.settings = data; }));
  }

  ngOnDestroy(): void { this.subscriptions.unsubscribe(); }



  openCanteen(canteen: LocalCanteen) {
    this.settingsService.openCanteen(canteen.canteen.id);
  }

  setNotification(event: any) {
    this.settings.notifications = event.detail.checked;
    this.updateSettings()

  }

  changeTime(event: any) {
    this.settings.notificationsTimeHour = Math.floor(event.detail.value / 60);
    this.settings.notificationsTimeMinute = event.detail.value % 60;
    this.updateSettings()
  }

  changeNotificationDay(event: any) {
    this.settings.notificationsDay = event.detail.value;
    this.updateSettings()
  }

  updateSettings() {
    this.settingsService.updateSettings(this.settings);
  }

  activatePush() { void this.notificationsService.activatePush(); }







}
