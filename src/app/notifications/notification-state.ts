import { LocalCanteen } from '../models/canteen';
import { Settings } from '../models/settings';

export type NotificationMode = 'LOCAL' | 'MIGRATING' | 'PUSH';
export type NotificationPermission = 'prompt' | 'granted' | 'denied';

export interface NotificationState {
  version: 1;
  mode: NotificationMode;
  promptSeen: boolean;
  consent: boolean;
  tokenKey?: string;
  confirmedTopics: string[];
  phase?: 'SUBSCRIBING' | 'CANCELLING_LOCAL' | 'ROLLBACK';
  cleanupTopics: string[];
  // The cancellation may have changed native alarms before the app stopped.
  restoreLocal?: boolean;
}

export interface NotificationPreferences {
  settings: Settings;
  canteens: LocalCanteen[];
}

export const INITIAL_NOTIFICATION_STATE: NotificationState = {
  version: 1, mode: 'LOCAL', promptSeen: false, consent: false,
  confirmedTopics: [], cleanupTopics: []
};
