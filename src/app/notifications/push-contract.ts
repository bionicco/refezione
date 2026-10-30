export type PushEnvironment = 'test' | 'prod';
export type ReferenceOffset = 0 | 1;

export interface DueSlot {
  deliveryDate: string;
  hhmm: string;
  referenceOffset: ReferenceOffset;
  menuDate: string;
  nominalAt: Date;
}

export interface Channel {
  environment: PushEnvironment;
  schoolId: number;
  hhmm: string;
  referenceOffset: ReferenceOffset;
}

export interface PushData {
  schemaVersion: '1';
  kind: 'MENU' | 'NO_FUTURE_MENU';
  schoolId: string;
  menuDate: string;
  deliveryId: string;
}

export function buildTopic(channel: Channel): string {
  const { environment, schoolId, hhmm, referenceOffset } = channel;
  if ((environment !== 'test' && environment !== 'prod') ||
      !Number.isSafeInteger(schoolId) || schoolId <= 0 ||
      !/^(?:[01]\d|2[0-3])(?:00|10|20|30|40|50)$/.test(hhmm) ||
      (referenceOffset !== 0 && referenceOffset !== 1)) {
    throw new Error('Invalid push channel');
  }
  return `menu_v1_${environment}_s${schoolId}_h${hhmm}_d${referenceOffset}`;
}
