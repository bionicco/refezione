import { LocalNotificationSchema } from '@capacitor/local-notifications';
import { addDays } from 'date-fns';
import { CalendarEventGroup } from '../models/event';
import { Settings } from '../models/settings';

const sound = 'android.resource://it.bionicco.refezione/raw/bubble.wav';
// New alerts carry the dedicated icon; already-pending ones keep the legacy
// "notification" icon from capacitor.config.ts until they fire.
const look = { smallIcon: 'ic_stat_school_menu', iconColor: '#0fa3b1' };

export function buildLocalNotificationPlan(settings: Settings, events: CalendarEventGroup[], now: Date): LocalNotificationSchema[] {
  if (!settings.notifications) return [];

  const at = (date: Date, days: number) => {
    const result = addDays(date, days - settings.notificationsDay);
    result.setHours(settings.notificationsTimeHour, settings.notificationsTimeMinute, 0, 0);
    return result;
  };
  const plan: LocalNotificationSchema[] = [];
  let lastMenuDate: Date | undefined;

  events.forEach((group, index) => {
    const enabled = group.events.filter(event => event.canteen.notifications);
    if (!enabled.length) return;
    if (!lastMenuDate || group.date > lastMenuDate) lastMenuDate = group.date;
    const notificationDate = at(group.date, 0);
    if (notificationDate <= now) return;

    const fullString = enabled.map(event => `${event.canteen.name}\n${event.foods.join('\n')}`).join('\n\n');
    plan.push({
      title: 'Menu del giorno',
      body: `giorno ${group.date.toLocaleDateString()}`,
      largeBody: fullString,
      id: index + 1,
      schedule: { at: notificationDate, repeats: false, allowWhileIdle: true },
      sound,
      ...look,
    });
  });

  if (lastMenuDate) {
    const notificationDate = at(lastMenuDate, 1);
    if (notificationDate > now) {
      plan.push({
        title: 'Nessun menu disponibile',
        body: 'Non risulta nessun menu disponibile per i prossimi giorni',
        largeBody: "Si prega di aprire l'app per fare un aggiornamento dei dati e verificare se sono disponibili nuovi dati per i prossimi giorni. Se non ci fossero riprovare piu tardi o nei prossimi giorni.",
        id: events.length + 2,
        schedule: { at: notificationDate, repeats: false, allowWhileIdle: true },
        sound,
        ...look,
      });
    }
  }
  return plan;
}
