import { buildTopic, Channel, PushData } from './push-contract';
import fixtures from './push-contract.fixtures.json';

describe('push topic contract', () => {
  it('uses the shared topic fixtures', () => {
    for (const { channel, topic } of fixtures.topics) {
      expect(buildTopic(channel as Channel)).toBe(topic);
    }
  });

  it('rejects invalid channel values at runtime', () => {
    for (const channel of fixtures.invalidChannels) {
      expect(() => buildTopic(channel as Channel)).toThrow();
    }
  });

  it('defines string-only payload data for FCM', () => {
    const data: PushData = {
      schemaVersion: '1', kind: 'MENU', schoolId: '1', menuDate: '2026-10-27', deliveryId: 'delivery-1'
    };
    expect(Object.values(data).every(value => typeof value === 'string')).toBeTrue();
  });
});
