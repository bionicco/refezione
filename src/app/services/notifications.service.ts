import { Injectable } from '@angular/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { lastValueFrom } from 'rxjs';
import { CalendarEventGroup } from '../models/event';
import { Settings } from '../models/settings';
import { EventsService } from './events.service';
import { buildLocalNotificationPlan } from './local-notification-plan';
import { SettingsService } from './settings.service';

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private localNotifications = LocalNotifications;
  private now = () => new Date();
  private pending: Promise<void> = Promise.resolve();
  private revision = 0;

  constructor(private settingsService: SettingsService, private eventService: EventsService) {
    this.settingsService.updatedSettings.subscribe(settings => { void this.setNotifications(settings); });
    this.eventService.events.subscribe(events => { void this.setNotifications(undefined, events); });
  }

  async setNotifications(settings?: Settings, events?: CalendarEventGroup[]): Promise<void> {
    const revision = ++this.revision;
    const suppliedEvents = events && this.snapshotEvents(events);
    const snapshotSettings = settings ? { ...settings } : { ...await this.settingsService.getSettings() };
    if (revision !== this.revision) return;
    const fetchedEvents = !snapshotSettings.notifications || suppliedEvents
      ? undefined
      : await lastValueFrom(this.eventService.getEvents(await this.settingsService.getMyCanteens()), { defaultValue: [] });
    if (revision !== this.revision) return;
    const snapshotEvents = suppliedEvents || this.snapshotEvents(fetchedEvents || []);

    const run = this.pending.catch(() => undefined).then(async () => {
      if (revision !== this.revision) return;
      await this.cancelPendingNow();
      if (revision !== this.revision || !snapshotSettings.notifications) return;
      let permission = await this.localNotifications.checkPermissions();
      if (revision !== this.revision) return;
      if (permission.display !== 'granted') permission = await this.localNotifications.requestPermissions();
      if (revision !== this.revision || permission.display !== 'granted') return;
      const notifications = buildLocalNotificationPlan(snapshotSettings, snapshotEvents, this.now());
      if (notifications.length) await this.localNotifications.schedule({ notifications });
    });
    this.pending = run;
    return run;
  }

  cancelPending(): Promise<void> {
    ++this.revision;
    const run = this.pending.catch(() => undefined).then(() => this.cancelPendingNow());
    this.pending = run;
    return run;
  }

  private async cancelPendingNow(): Promise<void> {
    const pending = await this.localNotifications.getPending();
    if (pending.notifications.length) await this.localNotifications.cancel(pending);
  }

  private snapshotEvents(events: CalendarEventGroup[]): CalendarEventGroup[] {
    return events.map(group => ({
      date: new Date(group.date),
      events: group.events.map(event => ({
        foods: [...event.foods],
        canteen: { ...event.canteen, canteen: { ...event.canteen.canteen } },
      })),
    }));
  }
}
