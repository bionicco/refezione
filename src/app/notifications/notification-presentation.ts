import { Injectable } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, Router } from '@angular/router';
import { AlertController, Platform } from '@ionic/angular';
import { filter, firstValueFrom } from 'rxjs';
import { SettingsService } from '../services/settings.service';
import { PushData } from './push-contract';

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

// Payloads come from outside the app: only the contract fields survive, anything
// unexpected (including stray tokens) is dropped before routing.
export function parsePushData(input: unknown): PushData | null {
  if (!input || typeof input !== 'object') return null;
  const { schemaVersion, kind, schoolId, menuDate, deliveryId } = input as Record<string, unknown>;
  if (schemaVersion !== '1' || (kind !== 'MENU' && kind !== 'NO_FUTURE_MENU')) return null;
  if (typeof schoolId !== 'string' || !/^[1-9]\d{0,9}$/.test(schoolId)) return null;
  if (typeof menuDate !== 'string' || !isRealDate(menuDate)) return null;
  if (typeof deliveryId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(deliveryId)) return null;
  return { schemaVersion, kind, schoolId, menuDate, deliveryId };
}

export function isRealDate(value: string): boolean {
  if (!isoDate.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

interface NativeNotification { title?: string; body?: string; data?: unknown }

@Injectable({ providedIn: 'root' })
export class NotificationPresenter {
  constructor(
    private router: Router,
    private platform: Platform,
    private settings: SettingsService,
    private alerts: AlertController,
  ) {}

  /** Opens the notified school/date. A school the user removed is never recreated. */
  async openPush(data: PushData): Promise<void> {
    const valid = parsePushData(data);
    if (!valid) return;
    await this.ready();
    if (!await this.settings.getCanteen(Number(valid.schoolId))) {
      await this.settings.presentToast('La mensa di questa notifica non è più tra le tue mense.', 'warning');
      return;
    }
    // Only validated, non-secret values go in the URL.
    await this.router.navigate(['/canteen-menu'], { queryParams: { id: valid.schoolId, menuDate: valid.menuDate, kind: valid.kind } });
  }

  /** In-app alert for a message received while the app is open; never schedules anything. */
  async presentForeground(data: PushData, title: string, body: string): Promise<void> {
    const valid = parsePushData(data);
    if (!valid || !title.trim() || !body.trim()) return;
    await this.ready();
    const [settings, canteen] = await Promise.all([this.settings.getSettings(), this.settings.getCanteen(Number(valid.schoolId))]);
    if (!settings.notifications || !canteen?.notifications) return;
    const alert = await this.alerts.create({
      header: title,
      message: body,
      cssClass: 'push-alert',
      buttons: [
        { text: 'Chiudi', role: 'cancel' },
        { text: 'Apri il menu', handler: () => this.openPush(valid) },
      ],
    });
    await alert.present();
  }

  async handleReceived(notification: NativeNotification): Promise<void> {
    const data = parsePushData(notification.data);
    if (data) await this.presentForeground(data, notification.title ?? '', notification.body ?? '');
  }

  async handleAction(notification: NativeNotification): Promise<void> {
    const data = parsePushData(notification.data);
    if (data) await this.openPush(data);
  }

  // Cold start: the click can arrive before storage and the first navigation.
  private async ready(): Promise<void> {
    await Promise.all([this.platform.ready(), this.settings.ready]);
    if (!this.router.navigated) {
      await firstValueFrom(this.router.events.pipe(
        filter(event => event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError)));
    }
  }
}
