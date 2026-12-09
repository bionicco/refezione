import { nearestHalfHour, isHalfHour } from './half-hour';

describe('half-hour notification time', () => {
  it('rounds old times to the nearest available slot', () => {
    expect(nearestHalfHour(12, 10)).toEqual({ hour: 12, minute: 0, nextDay: false });
    expect(nearestHalfHour(12, 20)).toEqual({ hour: 12, minute: 30, nextDay: false });
    expect(nearestHalfHour(12, 40)).toEqual({ hour: 12, minute: 30, nextDay: false });
    expect(nearestHalfHour(12, 50)).toEqual({ hour: 13, minute: 0, nextDay: false });
    expect(nearestHalfHour(23, 50)).toEqual({ hour: 0, minute: 0, nextDay: true });
  });

  it('recognizes only currently available minutes', () => {
    expect(isHalfHour(0)).toBeTrue();
    expect(isHalfHour(30)).toBeTrue();
    expect(isHalfHour(10)).toBeFalse();
  });
});
