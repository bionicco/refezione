import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Storage } from '@ionic/storage-angular';
import { AlertController } from '@ionic/angular';
import { BehaviorSubject } from 'rxjs';
import { environment } from '../../environments/environment';
import { NotificationCoordinator } from '../notifications/notification-coordinator';
import { INITIAL_NOTIFICATION_STATE, NotificationMode, NotificationPreferences, NotificationState } from '../notifications/notification-state';
import { EventsService } from './events.service';
import { FirebaseMessagingService } from './firebase-messaging.service';
import { LocalNotificationsService } from './local-notifications.service';
import { SettingsService } from './settings.service';

const STATE_KEY = 'pushNotificationState';
type Sync = 'READY' | 'PENDING' | 'DENIED' | 'ERROR';

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  readonly status$ = new BehaviorSubject<{ mode: NotificationMode; sync: Sync; message?: string }>({ mode: 'LOCAL', sync: 'READY' });
  private readonly isNative = Capacitor.getPlatform() === 'android';
  private coordinator?: NotificationCoordinator;
  private initializing?: Promise<void>;
  private revision = 0;
  private consentDialogPending = false;

  constructor(
    private settings: SettingsService,
    private events: EventsService,
    private local: LocalNotificationsService,
    private push: FirebaseMessagingService,
    private storage: Storage,
    private alerts: AlertController,
  ) {}

  initialize(): Promise<void> {
    if (!this.initializing) {
      this.initializing = this.start().catch(error => {
        this.consentDialogPending = false;
        void this.publish(error);
        this.initializing = undefined;
      });
    }
    return this.initializing;
  }

  private async start(): Promise<void> {
    await this.settings.ready;
    if (!this.isNative) {
      this.status$.next({ mode: 'LOCAL', sync: 'READY', message: 'Le notifiche sono disponibili nell’app Android.' });
      return;
    }
    const coordinator = new NotificationCoordinator({
      environment: environment.production ? 'prod' : 'test', isNative: this.isNative,
      state: {
        load: async () => (await this.storage.get(STATE_KEY)) || null,
        save: async (state: NotificationState) => { await this.storage.set(STATE_KEY, state); },
      },
      readPreferences: () => this.preferences(),
      local: this.local,
      push: this.push,
    });
    this.coordinator = coordinator;
    await coordinator.start();
    await this.publish();
    this.consentDialogPending = !coordinator.state.promptSeen && coordinator.state.mode === 'LOCAL';
    await this.ensurePushListeners();
    if (this.consentDialogPending) await this.showConsent();
    this.settings.updatedSettings.subscribe(() => { void this.reconcile(); });
    this.settings.updatedCanteens.subscribe(() => { void this.reconcile(); });
    this.events.events.subscribe(() => { void this.reconcile(); });
  }

  private async preferences(): Promise<NotificationPreferences> {
    const [settings, canteens] = await Promise.all([this.settings.getSettings(), this.settings.getMyCanteens()]);
    return { settings: { ...settings }, canteens: canteens.map(c => ({ ...c, canteen: { ...c.canteen } })) };
  }

  private async reconcile(): Promise<void> {
    const revision = ++this.revision;
    const preferences = await this.preferences();
    if (revision !== this.revision || !this.coordinator) return;
    if (this.consentDialogPending && this.coordinator.state.mode === 'LOCAL') return;
    try { await this.coordinator.reconcile(preferences); await this.publish(); }
    catch (error) { await this.publish(error); }
  }

  async retry(): Promise<void> {
    await this.initialize();
    if (this.initializing && this.coordinator) {
      await this.ensurePushListeners();
      await this.reconcile();
    }
  }

  private async ensurePushListeners(): Promise<void> {
    try { await this.push.listen(() => { void this.retryToken(); }); }
    catch (error) { await this.publish(error); }
  }

  private async retryToken(): Promise<void> {
    if (!this.coordinator) return;
    try { await this.coordinator.onTokenChanged(); await this.publish(); }
    catch (error) { await this.publish(error); }
  }

  async deferPush(): Promise<void> {
    await this.initialize();
    if (!this.coordinator) return;
    await this.coordinator.deferPush();
    await this.publish();
  }

  async activatePush(): Promise<void> {
    await this.initialize();
    if (!this.coordinator) return;
    this.status$.next({ mode: 'LOCAL', sync: 'PENDING', message: 'Attivazione in corso' });
    try {
      if (!await this.push.isConfigured()) throw new Error('Firebase non configurato su questa installazione');
      await this.coordinator.activatePush();
      await this.publish(this.coordinator.error);
    } catch (error) { await this.publish(error); }
  }

  private async publish(error?: unknown): Promise<void> {
    const state = this.coordinator?.state || INITIAL_NOTIFICATION_STATE;
    let localDenied = false;
    if (this.isNative && state.mode === 'LOCAL') {
      try { localDenied = await this.local.permissionStatus() === 'denied'; }
      catch (permissionError) { error ||= permissionError; }
    }
    const message = error instanceof Error ? error.message : localDenied ? 'Le notifiche sono disattivate nelle impostazioni Android.' : undefined;
    const sync: Sync = message?.includes('denied') || (!error && localDenied) ? 'DENIED' : error ? (state.mode === 'LOCAL' ? 'ERROR' : 'PENDING') : state.mode === 'MIGRATING' ? 'PENDING' : 'READY';
    this.status$.next({ mode: state.mode, sync, message });
  }

  private async showConsent(): Promise<void> {
    const alert = await this.alerts.create({
      header: 'Notifiche più aggiornate',
      message: 'Le notifiche possono ora arrivare direttamente dal servizio, usando i menu disponibili al momento dell’invio. Così saranno più aggiornate e non dovrai riaprire l’app per rinnovarle. Se scegli Non ora continuerai a usare le notifiche locali; potrai attivare le push dalle impostazioni.',
      backdropDismiss: true,
      buttons: [
        { text: 'Non ora', role: 'defer' },
        { text: 'Attiva le notifiche push', role: 'activate' },
      ],
    });
    const dismissed = alert.onDidDismiss();
    await alert.present();
    // Recording presentation as a deferred choice also covers backdrop and
    // Android back dismissal. Only the explicit activate button can consent.
    await this.coordinator!.deferPush();
    void dismissed.then(async ({ role }) => {
      this.consentDialogPending = false;
      await this.reconcile();
      if (role === 'activate') await this.activatePush();
    }).catch(error => {
      this.consentDialogPending = false;
      void this.publish(error);
    });
  }
}
