import {Activity} from '../models/activity';
import {ComparisonPeriod} from '../types/comparison';

export type CurveMetric = 'distance' | 'time' | 'speed' | 'elevation';

const DAY = 24 * 3600 * 1000;

/** Nombre de jours civils entre deux dates (l'arrondi absorbe le changement d'heure) */
function daysBetween(from: Date, to: Date): number {
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return Math.round((midnight(to) - midnight(from)) / DAY);
}

/**
 * Valeur cumulée (ou vitesse moyenne) à la fin de chaque jour de la période.
 * Le premier jour est à l'indice 0, ce qui superpose deux périodes ; les jours à venir n'ont pas de valeur.
 */
export function comparisonCurve(
  activities: Activity[], period: ComparisonPeriod, metric: CurveMetric, now = new Date()
): (number | null)[] {
  const length = daysBetween(period.startDate, period.endDate) + 1;
  const elapsed = daysBetween(period.startDate, now) + 1;
  const totals = Array.from({length}, () => ({value: 0, distance: 0}));

  for (const activity of activities) {
    const day = totals[daysBetween(period.startDate, new Date(activity.start_date))];
    if (!day) continue;
    day.distance += activity.distance;
    day.value += {
      distance: activity.distance,
      time: activity.moving_time,
      speed: activity.average_speed * activity.distance,
      elevation: activity.total_elevation_gain
    }[metric];
  }

  let value = 0;
  let distance = 0;
  return totals.map((day, index) => {
    value += day.value;
    distance += day.distance;
    if (index >= elapsed) return null;
    if (metric !== 'speed') return value;
    return distance > 0 ? value / distance : null;
  });
}
