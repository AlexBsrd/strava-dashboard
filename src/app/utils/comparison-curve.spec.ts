import {Activity} from '../models/activity';
import {ComparisonPeriod} from '../types/comparison';
import {comparisonCurve} from './comparison-curve';

const period = (start: string, end: string): ComparisonPeriod =>
  ({type: 'custom', label: '', startDate: new Date(start), endDate: new Date(end)});
const run = (start_date: string, distance: number, average_speed = 10): Activity =>
  ({start_date: new Date(start_date), distance, average_speed, moving_time: 60, total_elevation_gain: 5} as Activity);

describe('comparisonCurve', () => {
  const week = period('2026-03-02T00:00', '2026-03-08T23:59:59');

  it('cumulates from the first day of the period', () => {
    const curve = comparisonCurve([run('2026-03-03T08:00', 10), run('2026-03-05T20:00', 5)], week, 'distance');
    expect(curve).toEqual([0, 10, 10, 15, 15, 15, 15]);
  });

  it('stops at today for an ongoing period', () => {
    const curve = comparisonCurve([run('2026-03-02T08:00', 10)], week, 'distance', new Date('2026-03-04T12:00'));
    expect(curve).toEqual([10, 10, 10, null, null, null, null]);
  });

  it('weights the average speed by distance', () => {
    const curve = comparisonCurve([run('2026-03-03T08:00', 10, 10), run('2026-03-04T08:00', 30, 14)], week, 'speed');
    expect(curve.slice(0, 3)).toEqual([null, 10, 13]);
  });

  it('keeps the right day across a daylight saving change', () => {
    const month = period('2026-03-15T00:00', '2026-04-15T23:59:59');
    const curve = comparisonCurve([run('2026-04-15T00:30', 7)], month, 'distance');
    expect(curve.length).toBe(32);
    expect(curve[30]).toBe(0);
    expect(curve[31]).toBe(7);
  });
});
