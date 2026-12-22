import { buildTopic, PushEnvironment } from './push-contract';
import { INITIAL_NOTIFICATION_STATE, NotificationPermission, NotificationPreferences, NotificationState } from './notification-state';

export interface NotificationPorts {
  environment: PushEnvironment;
  isNative: boolean;
  state: {
    load(): Promise<NotificationState | null>;
    save(state: NotificationState): Promise<void>;
  };
  readPreferences(): Promise<NotificationPreferences>;
  local: {
    refresh(preferences: NotificationPreferences): Promise<void>;
    // Build and hold the complete local schedule from current preferences/cache before cutover.
    prepareRestore(preferences: NotificationPreferences): Promise<() => Promise<void>>;
    cancelPending(): Promise<void>;
    pause(): void;
    resume(): void;
  };
  push: {
    permissions(): Promise<NotificationPermission>;
    requestPermissions(): Promise<NotificationPermission>;
    getTokenKey(): Promise<string>;
    subscribe(topic: string): Promise<void>;
    unsubscribe(topic: string): Promise<void>;
  };
}

export class NotificationCoordinator {
  private current: NotificationState = this.snapshot(INITIAL_NOTIFICATION_STATE);
  private latestPreferences?: NotificationPreferences;
  private preferenceRevision = 0;
  private pending: Promise<unknown> = Promise.resolve();
  private started = false;
  private lastError?: unknown;

  constructor(private readonly ports: NotificationPorts) {}

  get state(): NotificationState { return this.snapshot(this.current); }
  get error(): unknown { return this.lastError; }

  start(): Promise<void> {
    const revision = this.preferenceRevision;
    return this.enqueue(async () => {
      this.current = (await this.ports.state.load()) || this.snapshot(INITIAL_NOTIFICATION_STATE);
      const storedPreferences = await this.ports.readPreferences();
      if (revision === this.preferenceRevision) this.latestPreferences = this.snapshot(storedPreferences);
      this.started = true;
      if (this.current.mode === 'LOCAL') {
        this.ports.local.resume();
      } else if (this.current.mode === 'MIGRATING') {
        this.ports.local.pause();
        await this.recoverMigration(this.preferences());
      } else {
        this.ports.local.pause();
        await this.reconcilePush(this.preferences());
      }
    });
  }

  deferPush(): Promise<void> {
    return this.enqueue(async () => {
      this.requireStarted();
      if (this.current.mode !== 'LOCAL') return;
      await this.save({ ...this.current, promptSeen: true, consent: false });
    });
  }

  remindPush(): Promise<void> {
    return this.enqueue(async () => {
      this.requireStarted();
      if (this.current.mode !== 'LOCAL') return;
      await this.save({ ...this.current, promptSeen: false, consent: false });
    });
  }

  activatePush(): Promise<void> {
    return this.enqueue(async () => {
      this.requireStarted();
      if (this.current.mode !== 'LOCAL' || !this.ports.isNative) return;
      await this.save({ ...this.current, promptSeen: true, consent: true });
      const permission = await this.ports.push.permissions();
      if (permission !== 'granted' && await this.ports.push.requestPermissions() !== 'granted') {
        this.lastError = new Error('Push permission denied');
        return;
      }
      const preferences = this.preferences();
      const tokenKey = await this.ports.push.getTokenKey();
      await this.save({ ...this.current, mode: 'MIGRATING', phase: 'SUBSCRIBING', tokenKey, cleanupTopics: [] });
      this.ports.local.pause();
      try {
        await this.subscribeDesired(preferences);
        await this.finishCutover(this.preferences());
      } catch (error) {
        if (this.state.mode === 'MIGRATING' && this.state.phase !== 'ROLLBACK') {
          await this.rollback(this.preferences(), this.current.phase === 'CANCELLING_LOCAL' || !!this.current.restoreLocal);
        }
        throw error;
      }
    });
  }

  reconcile(preferences: NotificationPreferences): Promise<void> {
    this.latestPreferences = this.snapshot(preferences);
    ++this.preferenceRevision;
    return this.enqueue(async () => {
      this.requireStarted();
      if (this.current.mode === 'LOCAL') await this.ports.local.refresh(this.preferences());
      if (this.current.mode === 'PUSH') await this.reconcilePush(this.preferences());
      if (this.current.mode === 'MIGRATING') await this.recoverMigration(this.preferences());
    });
  }

  onTokenChanged(): Promise<void> {
    return this.enqueue(async () => {
      this.requireStarted();
      if (this.current.mode === 'PUSH') await this.reconcilePush(this.preferences());
      if (this.current.mode === 'MIGRATING') await this.recoverMigration(this.preferences());
    });
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = this.pending.catch(() => undefined).then(async () => {
      this.lastError = undefined;
      await task();
    });
    this.pending = run.catch(error => { this.lastError = error; });
    return run;
  }

  private requireStarted(): void {
    if (!this.started) throw new Error('NotificationCoordinator.start() must complete first');
  }

  private preferences(): NotificationPreferences {
    if (!this.latestPreferences) throw new Error('Notification preferences unavailable');
    return this.snapshot(this.latestPreferences);
  }

  private async save(next: NotificationState): Promise<void> {
    await this.ports.state.save(next);
    this.current = this.snapshot(next);
  }

  private snapshot<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  }

  private desiredTopics(preferences: NotificationPreferences): string[] {
    if (!preferences.settings.notifications) return [];
    const { notificationsDay, notificationsTimeHour, notificationsTimeMinute } = preferences.settings;
    const hhmm = `${String(notificationsTimeHour).padStart(2, '0')}${String(notificationsTimeMinute).padStart(2, '0')}`;
    return [...new Set(preferences.canteens.filter(c => c.notifications).map(c => buildTopic({
      environment: this.ports.environment, schoolId: c.canteen.id, hhmm,
      referenceOffset: notificationsDay as 0 | 1
    })))].sort();
  }

  private sameTopics(left: string[], right: string[]): boolean {
    const sorted = [...right].sort();
    return left.length === sorted.length && left.every((topic, index) => topic === sorted[index]);
  }

  private async subscribeDesired(preferences: NotificationPreferences): Promise<void> {
    for (const topic of this.desiredTopics(preferences)) {
      if (this.current.confirmedTopics.includes(topic)) continue;
      await this.save({ ...this.current, cleanupTopics: [...new Set([...this.current.cleanupTopics, topic])] });
      await this.ports.push.subscribe(topic);
      await this.save({ ...this.current, confirmedTopics: [...this.current.confirmedTopics, topic] });
    }
  }

  private async finishCutover(preferences: NotificationPreferences): Promise<void> {
    const restore = await this.ports.local.prepareRestore(preferences);
    if (!this.sameTopics(this.desiredTopics(this.preferences()), this.current.confirmedTopics)) {
      throw new Error('Preferences changed during push migration');
    }
    await this.save({ ...this.current, phase: 'CANCELLING_LOCAL', restoreLocal: true });
    try {
      await this.ports.local.cancelPending();
      await this.save({ ...this.current, mode: 'PUSH', phase: undefined, cleanupTopics: [], restoreLocal: undefined });
    } catch (error) {
      await this.rollback(preferences, true, restore);
      throw error;
    }
  }

  private async recoverMigration(preferences: NotificationPreferences): Promise<void> {
    if (this.current.phase !== 'CANCELLING_LOCAL' || !this.current.consent) {
      await this.rollback(preferences, !!this.current.restoreLocal);
      return;
    }
    try {
      const desired = this.desiredTopics(preferences);
      if (this.sameTopics(desired, this.current.confirmedTopics) &&
          await this.ports.push.permissions() === 'granted' &&
          await this.ports.push.getTokenKey() === this.current.tokenKey) {
        await this.finishCutover(preferences);
        return;
      }
    } catch (error) {
      if (this.current.mode === 'MIGRATING' && this.current.phase === 'CANCELLING_LOCAL') {
        await this.rollback(this.preferences(), true);
      }
      throw error;
    }
    await this.rollback(this.preferences(), true);
  }

  private async rollback(preferences: NotificationPreferences, restoreNeeded: boolean, preparedRestore?: () => Promise<void>): Promise<void> {
    await this.save({ ...this.current, mode: 'MIGRATING', phase: 'ROLLBACK', restoreLocal: restoreNeeded });
    for (const topic of [...new Set([...this.current.cleanupTopics, ...this.current.confirmedTopics])]) {
      await this.ports.push.unsubscribe(topic);
      await this.save({ ...this.current,
        cleanupTopics: this.current.cleanupTopics.filter(value => value !== topic),
        confirmedTopics: this.current.confirmedTopics.filter(value => value !== topic)
      });
    }
    if (restoreNeeded) await (preparedRestore || await this.ports.local.prepareRestore(preferences))();
    await this.save({ ...this.current, mode: 'LOCAL', phase: undefined, tokenKey: undefined, restoreLocal: undefined });
    this.ports.local.resume();
    if (!restoreNeeded) await this.ports.local.refresh(preferences);
  }

  private async reconcilePush(preferences: NotificationPreferences): Promise<void> {
    if (await this.ports.push.permissions() !== 'granted') throw new Error('Push permission is not granted');
    const tokenKey = await this.ports.push.getTokenKey();
    if (tokenKey !== this.current.tokenKey) {
      await this.save({ ...this.current, tokenKey, confirmedTopics: [], cleanupTopics: [] });
    }
    for (const topic of this.current.cleanupTopics) {
      await this.ports.push.unsubscribe(topic);
      await this.save({ ...this.current, cleanupTopics: this.current.cleanupTopics.filter(value => value !== topic) });
    }
    const desired = this.desiredTopics(preferences);
    for (const topic of this.current.confirmedTopics.filter(value => !desired.includes(value))) {
      await this.ports.push.unsubscribe(topic);
      await this.save({ ...this.current, confirmedTopics: this.current.confirmedTopics.filter(value => value !== topic) });
    }
    for (const topic of desired.filter(value => !this.current.confirmedTopics.includes(value))) {
      await this.save({ ...this.current, cleanupTopics: [...this.current.cleanupTopics, topic] });
      await this.ports.push.subscribe(topic);
      await this.save({ ...this.current, confirmedTopics: [...this.current.confirmedTopics, topic], cleanupTopics: this.current.cleanupTopics.filter(value => value !== topic) });
    }
  }
}
