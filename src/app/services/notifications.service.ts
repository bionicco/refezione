import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Storage } from '@ionic/storage-angular';
import { AlertController } from '@ionic/angular';
import { BehaviorSubject } from 'rxjs';
import { environment } from '../../environments/environment';
import { NotificationCoordinator } from '../notifications/notification-coordinator';
import { isHalfHour, nearestHalfHour } from '../notifications/half-hour';
import { INITIAL_NOTIFICATION_STATE, NotificationMode, NotificationPreferences, NotificationState } from '../notifications/notification-state';
import { EventsService } from './events.service';
import { FirebaseMessagingService } from './firebase-messaging.service';
import { LocalNotificationsService } from './local-notifications.service';
import { SettingsService } from './settings.service';

const STATE_KEY = 'pushNotificationState';
const HALF_HOUR_PROMPT_KEY = 'halfHourPromptSeen';
type Sync = 'READY' | 'PENDING' | 'DENIED' | 'ERROR';

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  readonly status$ = new BehaviorSubject<{ mode: NotificationMode; sync: Sync; message?: string }>({ mode: 'LOCAL', sync: 'READY' });
  private readonly isNative = Capacitor.getPlatform() === 'android';
  private coordinator?: NotificationCoordinator;
  private initializing?: Promise<void>;
  private revision = 0;
  private tokenRevision = 0;
  private reconciling = 0;
  private consentDialogPending = false;
  private observing = false;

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
      if (this.isNative) this.observeChanges();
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
    const persisted = (await this.storage.get(STATE_KEY)) as NotificationState | null;
    if (persisted && persisted.mode !== 'LOCAL') {
      this.status$.next({ mode: persisted.mode, sync: 'PENDING' });
    }
    const coordinator = new NotificationCoordinator({
      environment: environment.pushEnvironment, isNative: this.isNative,
      state: {
        load: async () => persisted || null,
        save: async (state: NotificationState) => { await this.storage.set(STATE_KEY, state); },
      },
      readPreferences: () => this.preferences(),
      local: this.local,
      push: this.push,
    });
    this.coordinator = coordinator;
    // Listen even if startup fails (e.g. a subscribe offline): a notification
    // tap on a cold start must still reach the presenter. listen() is idempotent.
    try { await coordinator.start(); }
    catch (error) { await this.ensurePushListeners(); throw error; }
    await this.publish();
    this.consentDialogPending = !coordinator.state.promptSeen && coordinator.state.mode === 'LOCAL';
    await this.ensurePushListeners();
    await this.offerHalfHourTime();
    if (!isHalfHour((await this.settings.getSettings()).notificationsTimeMinute)) this.consentDialogPending = false;
    if (this.consentDialogPending) await this.showConsent(coordinator);
  }

  private async offerHalfHourTime(): Promise<void> {
    const previous = { ...await this.settings.getSettings() };
    if (isHalfHour(previous.notificationsTimeMinute) || await this.storage.get(HALF_HOUR_PROMPT_KEY)) return;
    const proposed = nearestHalfHour(previous.notificationsTimeHour, previous.notificationsTimeMinute);
    const time = (hour: number, minute: number) => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    const nextDay = proposed.nextDay ? ' (mezzanotte del giorno seguente)' : '';
    const alert = await this.alerts.create({
      header: 'Nuovo orario delle notifiche',
      message: `Il tuo orario attuale è ${time(previous.notificationsTimeHour, previous.notificationsTimeMinute)}. Le notifiche push ora usano intervalli di mezz’ora: proponiamo ${time(proposed.hour, proposed.minute)}${nextDay}. La scelta «Giorno stesso» o «Giorno successivo» resta invariata. Puoi scegliere un altro orario nelle impostazioni.`,
      backdropDismiss: true,
      buttons: [
        { text: 'Non ora', role: 'defer' },
        { text: `Conferma ${time(proposed.hour, proposed.minute)}`, role: 'confirm' },
      ],
    });
    const dismissed = alert.onDidDismiss();
    await alert.present();
    const { role } = await dismissed;
    if (role === 'confirm') {
      const current = await this.settings.getSettings();
      if (current.notificationsTimeHour === previous.notificationsTimeHour &&
          current.notificationsTimeMinute === previous.notificationsTimeMinute) {
        await this.settings.updateSettings({ ...current, notificationsTimeHour: proposed.hour, notificationsTimeMinute: proposed.minute });
      }
    }
    await this.storage.set(HALF_HOUR_PROMPT_KEY, true);
  }

  private observeChanges(): void {
    if (this.observing) return;
    this.observing = true;
    const onChange = () => { void this.reconcileAfterInitialization(); };
    this.settings.updatedSettings.subscribe(onChange);
    this.settings.updatedCanteens.subscribe(onChange);
    this.events.events.subscribe(onChange);
    window.addEventListener('online', () => { void this.retry(); });
  }

  private async reconcileAfterInitialization(): Promise<void> {
    const revision = ++this.revision;
    await this.initialize();
    if (revision !== this.revision) return;
    // One retry for a change that arrived during a failed startup. A later
    // change or online event can retry again if the network remains down.
    const restarted = !this.initializing;
    if (restarted) await this.initialize();
    if (revision !== this.revision || !this.initializing) return;
    // A successful PUSH startup already reconciles the latest preferences.
    // LOCAL startup only resumes its planner, so it still needs a refresh.
    if (restarted && this.coordinator?.state.mode !== 'LOCAL') return;
    await this.reconcile(revision);
  }

  private async preferences(): Promise<NotificationPreferences> {
    const [settings, canteens] = await Promise.all([this.settings.getSettings(), this.settings.getMyCanteens()]);
    return { settings: { ...settings }, canteens: canteens.map(c => ({ ...c, canteen: { ...c.canteen } })) };
  }

  private async reconcile(revision = ++this.revision): Promise<void> {
    this.reconciling++;
    try {
      const preferences = await this.preferences();
      if (revision !== this.revision || !this.coordinator) return;
      if (this.consentDialogPending && this.coordinator.state.mode === 'LOCAL') return;
      const mode = this.coordinator.state.mode;
      if (mode !== 'LOCAL') this.status$.next({ mode, sync: 'PENDING' });
      await this.coordinator.reconcile(preferences);
      if (revision === this.revision) await this.publish();
    } catch (error) { if (revision === this.revision) await this.publish(error); }
    finally { this.reconciling--; }
  }

  async retry(): Promise<void> {
    const alreadyStarted = !!this.initializing;
    await this.initialize();
    if (alreadyStarted && this.initializing && this.coordinator) {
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
    // A token refresh reads no preferences, so it must not invalidate a
    // preference reconcile still in flight (that change would be dropped).
    const revision = ++this.tokenRevision;
    const current = () => revision === this.tokenRevision && !this.reconciling;
    const mode = this.coordinator.state.mode;
    if (mode !== 'LOCAL') this.status$.next({ mode, sync: 'PENDING' });
    try {
      await this.coordinator.onTokenChanged();
      if (current()) await this.publish();
    } catch (error) { if (current()) await this.publish(error); }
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
    try {
      if (this.coordinator.state.mode === 'LOCAL' && !this.coordinator.state.promptSeen) await this.coordinator.deferPush();
      if (!isHalfHour((await this.settings.getSettings()).notificationsTimeMinute)) {
        await this.publish(undefined, 'Scegli un orario a :00 o :30 nelle impostazioni prima di attivare le push.');
        return;
      }
      this.status$.next({ mode: 'LOCAL', sync: 'PENDING', message: 'Attivazione in corso' });
      if (!await this.push.isConfigured()) {
        await this.publish(undefined, 'Firebase non configurato su questa installazione');
        return;
      }
      await this.coordinator.activatePush();
      await this.publish(this.coordinator.error);
    } catch (error) { await this.publish(error); }
  }

  private async publish(error?: unknown, friendlyMessage?: string): Promise<void> {
    const state = this.coordinator?.state || INITIAL_NOTIFICATION_STATE;
    let localDenied = false;
    if (this.isNative && state.mode === 'LOCAL') {
      try { localDenied = await this.local.permissionStatus() === 'denied'; }
      catch (permissionError) { error ||= permissionError; }
    }
    const permissionDenied = error instanceof Error && /(?:notification|push) permission (?:denied|is not granted)/i.test(error.message);
    const message = permissionDenied ? (state.mode === 'LOCAL' ? undefined : 'Le notifiche sono disattivate nelle impostazioni Android.')
      : friendlyMessage || (error ? 'Impossibile aggiornare le notifiche. Riprova più tardi.' : undefined);
    const sync: Sync = localDenied || permissionDenied ? 'DENIED' : error || friendlyMessage ? (state.mode === 'LOCAL' ? 'ERROR' : 'PENDING') : state.mode === 'MIGRATING' ? 'PENDING' : 'READY';
    this.status$.next({ mode: state.mode, sync, message });
  }

  private async showConsent(coordinator: NotificationCoordinator): Promise<void> {
    const alert = await this.alerts.create({
      header: 'Notifiche più aggiornate',
      message: 'Le notifiche possono ora arrivare direttamente dal servizio, usando i menu disponibili al momento dell’invio. Così saranno più aggiornate e non dovrai riaprire l’app per rinnovarle. Con «Non ora» continuerai a usare le notifiche locali e potrai attivare le push dalle impostazioni. Con «Ricordamelo più tardi» riproporremo questa scelta al prossimo avvio.',
      backdropDismiss: true,
      buttons: [
        { text: 'Non ora', role: 'defer' },
        {
          text: 'Ricordamelo più tardi',
          role: 'remind',
          handler: async () => {
            try {
              await presentationRecorded;
              await coordinator.remindPush();
              return true;
            } catch (error) {
              await this.publish(error);
              return false;
            }
          },
        },
        { text: 'Attiva le notifiche push', role: 'activate' },
      ],
    });
    const dismissed = alert.onDidDismiss();
    const presentationRecorded = alert.present().then(() => coordinator.deferPush());
    await presentationRecorded;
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
