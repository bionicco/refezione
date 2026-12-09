export function isHalfHour(minute: number): boolean {
  return minute === 0 || minute === 30;
}

export function nearestHalfHour(hour: number, minute: number): { hour: number; minute: number; nextDay: boolean } {
  const rounded = Math.floor((hour * 60 + minute + 15) / 30) * 30;
  return { hour: Math.floor(rounded / 60) % 24, minute: rounded % 60, nextDay: rounded >= 24 * 60 };
}
