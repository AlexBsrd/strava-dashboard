import {Activity} from '../models/activity';
import {getYearFromPeriod, PeriodType} from '../types/period';
import {dayKey} from './highlights';

/** Un jour ou un mois du graphique de volume */
export interface VolumeBucket {
  start: Date;
  value: number;
}

export interface Volume {
  unit: 'day' | 'month';
  buckets: VolumeBucket[];
  /** Position de la plus grosse barre, -1 si tout est à zéro */
  best: number;
}

/**
 * Volume par jour (7 ou 30 derniers jours) ou par mois (année).
 * Pour l'année en cours, les mois à venir ne sont pas renvoyés.
 */
export function volumeByPeriod(
  activities: Activity[],
  period: PeriodType,
  value: (activity: Activity) => number,
  now = new Date()
): Volume {
  const unit = period === 'week' || period === 'month' ? 'day' : 'month';
  let buckets: VolumeBucket[];

  if (unit === 'month') {
    const year = getYearFromPeriod(period) ?? now.getFullYear();
    const count = year === now.getFullYear() ? now.getMonth() + 1 : 12;
    buckets = Array.from({length: count}, (_, month) => ({start: new Date(year, month, 1), value: 0}));
    for (const activity of activities) {
      const date = new Date(activity.start_date);
      const bucket = date.getFullYear() === year ? buckets[date.getMonth()] : undefined;
      if (bucket) bucket.value += value(activity) || 0;
    }
  } else {
    const days = period === 'week' ? 7 : 30;
    buckets = Array.from({length: days + 1}, (_, i) => ({
      start: new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + i),
      value: 0
    }));
    const byDay = new Map(buckets.map(bucket => [dayKey(bucket.start), bucket]));
    for (const activity of activities) {
      const bucket = byDay.get(dayKey(activity.start_date));
      if (bucket) bucket.value += value(activity) || 0;
    }
    // La période glisse à l'heure près et déborde sur un jour de plus : on ne le montre que s'il compte
    if (buckets[0].value === 0) buckets.shift();
  }

  const max = Math.max(...buckets.map(bucket => bucket.value));
  return {unit, buckets, best: max > 0 ? buckets.findIndex(bucket => bucket.value === max) : -1};
}
