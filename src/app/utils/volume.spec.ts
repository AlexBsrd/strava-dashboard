import {Activity} from '../models/activity';
import {volumeByPeriod} from './volume';

const run = (date: string, distance: number) => ({start_date: new Date(date), distance} as Activity);
const distance = (a: Activity) => a.distance;
const now = new Date(2026, 11, 23, 14, 0);

describe('volumeByPeriod', () => {
  it('groups the current year by month, without the months to come', () => {
    const volume = volumeByPeriod(
      [run('2026-03-02T10:00', 10), run('2026-03-20T10:00', 5), run('2026-06-01T10:00', 8)],
      'current_year', distance, new Date(2026, 6, 4));
    expect(volume.unit).toBe('month');
    expect(volume.buckets.map(b => b.value)).toEqual([0, 0, 15, 0, 0, 8, 0]);
    expect(volume.best).toBe(2);
  });

  it('shows the twelve months of a past year', () => {
    const volume = volumeByPeriod([run('2025-12-31T10:00', 12)], '2025', distance, now);
    expect(volume.buckets.length).toBe(12);
    expect(volume.best).toBe(11);
  });

  it('groups the last 7 days by day', () => {
    const volume = volumeByPeriod([run('2026-12-22T18:00', 10), run('2026-12-22T07:00', 3)], 'week', distance, now);
    expect(volume.unit).toBe('day');
    expect(volume.buckets.length).toBe(7);
    expect(volume.buckets[5].value).toBe(13);
  });

  it('keeps the extra day when the rolling period reaches it', () => {
    const volume = volumeByPeriod([run('2026-12-16T18:00', 10)], 'week', distance, now);
    expect(volume.buckets.length).toBe(8);
    expect(volume.best).toBe(0);
  });

  it('has no best bucket without activity', () => {
    expect(volumeByPeriod([], 'month', distance, now).best).toBe(-1);
  });
});
