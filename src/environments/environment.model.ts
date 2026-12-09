import type { PushEnvironment } from '../app/notifications/push-contract';

export interface AppEnvironment {
  production: boolean;
  pushEnvironment: PushEnvironment;
}
