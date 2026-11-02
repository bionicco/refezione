import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { lastValueFrom } from 'rxjs';
import { CalendarEventGroup } from '../models/event';
import { Settings } from '../models/settings';
import { EventsService } from './events.service';
import { buildLocalNotificationPlan } from './local-notification-plan';
import { SettingsService } from './settings.service';
import { NotificationPreferences } from '../notifications/notification-state';
import { NotificationPermission } from '../notifications/notification-state';

@Injectable({ providedIn: 'root' })
export class LocalNotificationsService {
  private localNotifications = LocalNotifications;
  private now = () => new Date();
  private pending: Promise<void> = Promise.resolve();
  private revision = 0;
  private paused = false;
  private isNative = Capacitor.isNativePlatform();

  constructor(private settingsService: SettingsService, private eventService: EventsService) {}

  pause(): void { this.paused = true; ++this.revision; }
  resume(): void { this.paused = false; }

  async permissionStatus(): Promise<NotificationPermission> {
    const { display } = await this.localNotifications.checkPermissions();
    if (display === 'granted') return 'granted';
    if (display === 'prompt' || display === 'prompt-with-rationale') return 'prompt';
    return 'denied';
  }

  async refresh(preferences: NotificationPreferences): Promise<void> {
    await this.setNotifications(preferences.settings);
  }

  async prepareRestore(preferences: NotificationPreferences): Promise<() => Promise<void>> {
    const enabled = preferences.settings.notifications ? preferences.canteens.filter(c => c.notifications) : [];
    const raw = await Promise.all(enabled.map(c => this.settingsService.getCachedResultOrNull(c)));
    if (raw.some(item => item === null)) throw new Error('Cached menu unavailable for local restoration');
    // Cached events contain the canteen object from the last download. Rebind it to
    // the current selection so a changed school flag cannot restore stale alarms.
    const events = this.eventService.normalizeEvents(raw.flatMap((item, index) =>
      (item || []).map(event => ({ ...event, canteen: enabled[index] }))), enabled);
    const plan = buildLocalNotificationPlan(preferences.settings, events, this.now());
    return async () => {
      await this.cancelPending();
      if (plan.length) await this.localNotifications.schedule({ notifications: plan });
    };
  }

  async setNotifications(settings?: Settings, events?: CalendarEventGroup[]): Promise<void> {
    if (!this.isNative || this.paused) return;
    const revision = ++this.revision;
    const suppliedEvents = events && this.snapshotEvents(events);
    const snapshotSettings = settings ? { ...settings } : { ...await this.settingsService.getSettings() };
    if (revision !== this.revision) return;
    const fetchedEvents = !snapshotSettings.notifications || suppliedEvents
      ? undefined
      : await lastValueFrom(this.eventService.getEvents(
          (await this.settingsService.getMyCanteens()).filter(canteen => canteen.notifications),
          { requireCacheOnFailure: true }), { defaultValue: [] });
    if (revision !== this.revision) return;
    const snapshotEvents = suppliedEvents || this.snapshotEvents(fetchedEvents || []);

    const run = this.pending.catch(() => undefined).then(async () => {
      if (revision !== this.revision) return;
      const notifications = buildLocalNotificationPlan(snapshotSettings, snapshotEvents, this.now());
      if (notifications.length) {
        let permission = await this.permissionStatus();
        if (revision !== this.revision) return;
        if (permission === 'prompt') {
          const result = await this.localNotifications.requestPermissions();
          permission = result.display === 'granted' ? 'granted' : 'denied';
        }
        if (revision !== this.revision) return;
        if (permission !== 'granted') throw new Error('Local notification permission denied');
      }
      await this.cancelPendingNow();
      if (revision !== this.revision) return;
      if (notifications.length) await this.localNotifications.schedule({ notifications });
    });
    this.pending = run;
    return run;
  }

  cancelPending(): Promise<void> {
    if (!this.isNative) return Promise.resolve();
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
