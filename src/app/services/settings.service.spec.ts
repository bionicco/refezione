import { SettingsService } from './settings.service';
import { LocalCanteen } from '../models/canteen';
import { Settings } from '../models/settings';

describe('SettingsService persistence', () => {
  it('keeps school names, colours, flags and notification time under existing storage keys', async () => {
    const saved = new Map<string, unknown>();
    const storage = {
      create: async () => storage,
      get: async (key: string) => JSON.parse(JSON.stringify(saved.get(key) ?? null)),
      set: async (key: string, value: unknown) => { saved.set(key, JSON.parse(JSON.stringify(value))); },
    };
    const canteen: LocalCanteen = {
      name: 'Scuola Verdi', color: '#7eb0d5', notifications: false,
      canteen: { id: 7, name: 'Menu', calendarId: 'calendar', description: '', city: 'Roma', province: 'RM', separator: ';', reference: { name: 'Comune' } },
    };
    const settings: Settings = { notifications: true, notificationsDay: 1, notificationsTimeHour: 12, notificationsTimeMinute: 10 };
    const service = new SettingsService(storage as any, {} as any, {} as any);
    await service.init();
    await service.saveCanteens([canteen]);
    await service.updateSettings(settings);
    canteen.name = 'Changed in memory';
    settings.notificationsTimeMinute = 30;
    expect(await service.getMyCanteens()).toEqual([{ ...canteen, name: 'Scuola Verdi' }]);
    expect(await service.getSettings()).toEqual({ notifications: true, notificationsDay: 1, notificationsTimeHour: 12, notificationsTimeMinute: 10 });
    expect([...saved.keys()].sort()).toEqual(['myCanteens', 'settings']);
  });
});
