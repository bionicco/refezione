import { Injectable } from '@angular/core';
import { registerPlugin } from '@capacitor/core';
import { FirebaseMessaging, Notification as FirebaseNotification } from '@capacitor-firebase/messaging';
import { Subject } from 'rxjs';
import { NotificationPermission } from '../notifications/notification-state';

interface PushTopicsPlugin {
  isConfigured(): Promise<{ configured: boolean }>;
  subscribe(options: { topic: string }): Promise<void>;
  unsubscribe(options: { topic: string }): Promise<void>;
}

const PushTopics = registerPlugin<PushTopicsPlugin>('PushTopics');

@Injectable({ providedIn: 'root' })
export class FirebaseMessagingService {
  private messaging = FirebaseMessaging;
  readonly received$ = new Subject<FirebaseNotification>();
  readonly actions$ = new Subject<FirebaseNotification>();
  private listening?: Promise<void>;

  async isConfigured(): Promise<boolean> { return (await PushTopics.isConfigured()).configured; }
  async permissions(): Promise<NotificationPermission> {
    return this.permission((await this.messaging.checkPermissions()).receive);
  }
  async requestPermissions(): Promise<NotificationPermission> {
    return this.permission((await this.messaging.requestPermissions()).receive);
  }
  async getTokenKey(): Promise<string> {
    const token = (await this.messaging.getToken()).token;
    if (!token) throw new Error('FCM token unavailable');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
    return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
  }
  async subscribe(topic: string): Promise<void> { await PushTopics.subscribe({ topic }); }
  async unsubscribe(topic: string): Promise<void> { await PushTopics.unsubscribe({ topic }); }
  listen(onTokenChanged: () => void): Promise<void> {
    if (!this.listening) {
      this.listening = this.addListeners(onTokenChanged).catch(error => {
        this.listening = undefined;
        throw error;
      });
    }
    return this.listening;
  }

  private async addListeners(onTokenChanged: () => void): Promise<void> {
    const handles = [];
    try {
      handles.push(await this.messaging.addListener('tokenReceived', onTokenChanged));
      handles.push(await this.messaging.addListener('notificationReceived', event => this.received$.next(event.notification)));
      handles.push(await this.messaging.addListener('notificationActionPerformed', event => this.actions$.next(event.notification)));
    } catch (error) {
      await Promise.all(handles.map(handle => handle.remove()));
      throw error;
    }
  }

  private permission(value: string): NotificationPermission {
    if (value === 'granted') return value;
    if (value === 'prompt' || value === 'prompt-with-rationale') return 'prompt';
    return 'denied';
  }
}
