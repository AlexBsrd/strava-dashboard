import {Activity} from '../models/activity';
import {getSportMetadata, SportCategory} from '../types/sport-config';

/** Altitude officielle de l'Everest (relevé sino-népalais de 2020) */
export const EVEREST_M = 8849;
/** Circonférence de la Terre à l'équateur */
export const EARTH_KM = 40075;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Totals {
  count: number;
  distance: number;   // km
  movingTime: number; // s
  elevation: number;  // m
}

export function totals(activities: Activity[]): Totals {
  return activities.reduce((t, a) => ({
    count: t.count + 1,
    distance: t.distance + (a.distance || 0),
    movingTime: t.movingTime + (a.moving_time || 0),
    elevation: t.elevation + (a.total_elevation_gain || 0)
  }), {count: 0, distance: 0, movingTime: 0, elevation: 0});
}

/** Jour local au format YYYY-MM-DD */
export const dayKey = (date: Date | string) => new Date(date).toLocaleDateString('sv-SE');

const between = (activities: Activity[], from: Date, to: Date) =>
  activities.filter(a => {
    const t = new Date(a.start_date);
    return t >= from && t <= to;
  });

/** Lundi 00:00 de la semaine en cours */
export function startOfWeek(now: Date): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return d;
}

/** Semaine en cours (depuis lundi) et semaine dernière arrêtée au même moment, pour une comparaison juste */
export function weekSummary(activities: Activity[], now = new Date()) {
  const start = startOfWeek(now);
  return {
    current: totals(between(activities, start, now)),
    previous: totals(between(activities, new Date(start.getTime() - 7 * DAY_MS), new Date(now.getTime() - 7 * DAY_MS)))
  };
}

export type RecordKind = 'distance' | 'elevation';
const RECORD_CATEGORIES: SportCategory[] = ['running', 'cycling', 'walking'];

export interface RecentRecord {
  activity: Activity;
  category: SportCategory;
  kind: RecordKind;
  value: number;
  previous: number;
}

/**
 * Activités depuis `since` qui battent toutes les précédentes de leur catégorie (distance ou dénivelé).
 * La toute première activité d'une catégorie n'est pas un record. Un seul record par catégorie et type : le dernier.
 */
export function recentRecords(activities: Activity[], since: Date): RecentRecord[] {
  const sorted = [...activities].sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime());
  const best = new Map<string, number>();
  const records = new Map<string, RecentRecord>();

  for (const activity of sorted) {
    const category = getSportMetadata(activity.sport_type || activity.type).category;
    if (!RECORD_CATEGORIES.includes(category)) continue;

    for (const [kind, value] of [['distance', activity.distance], ['elevation', activity.total_elevation_gain]] as [RecordKind, number][]) {
      const key = `${category}-${kind}`;
      const previous = best.get(key);
      if (previous !== undefined && value > previous && new Date(activity.start_date) >= since) {
        records.set(key, {activity, category, kind, value, previous});
      }
      if (previous === undefined || value > previous) best.set(key, value || 0);
    }
  }
  return [...records.values()];
}

const DISTANCE_STEPS = [100, 250, 500, 750, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000, 15000, 20000];

/** Prochain palier de distance (km) au-dessus de `distance` */
export function nextDistanceStep(distance: number): number {
  return DISTANCE_STEPS.find(s => s > distance) ?? Math.ceil((distance + 1) / 5000) * 5000;
}

/** Plus longue suite de jours consécutifs avec au moins une activité */
export function longestStreak(activities: Activity[]): number {
  const days = [...new Set(activities.map(a => dayKey(a.start_date)))].sort();
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of days) {
    const expected = previous ? new Date(`${previous}T12:00`) : null;
    expected?.setDate(expected.getDate() + 1);
    run = expected && dayKey(expected) === day ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  return best;
}

export interface RecapSport {
  type: string;
  labelKey: string;
  count: number;
  distance: number;
  time: number; // temps écoulé (s)
}

/** Sport sur lequel portent les stats du bilan : celui où l'on a passé le plus de temps */
export interface RecapFocus {
  key: string;      // catégorie (running, cycling, walking) ou type Strava
  labelKey: string;
  icon: string;     // type Strava représentatif, pour l'icône
  count: number;
}

export interface YearRecap extends Totals {
  year: number;
  /** Toutes activités confondues : nombre, durée */
  all: Totals;
  /** Le sport retenu ; distance, dénivelé, mois, plus longue sortie et plus gros dénivelé ne portent que sur lui */
  focus: RecapFocus | null;
  activeDays: number;
  longestStreak: number;
  bestMonth: { month: number; distance: number } | null;
  months: number[];               // distance (km) par mois
  sports: RecapSport[];           // triés par temps écoulé
  longest: Activity | null;
  biggestClimb: Activity | null;
}

/** Dernière année dont le bilan est ouvert : l'année en cours à partir du 1er décembre */
export const latestRecapYear = (now = new Date()): number =>
  now.getMonth() === 11 ? now.getFullYear() : now.getFullYear() - 1;

/** Course, vélo et marche regroupent leurs variantes (trail, VTT, rando…) ; les autres sports restent par type */
const GROUPED_CATEGORIES: SportCategory[] = ['running', 'cycling', 'walking'];

function focusKey(type: string): { key: string; labelKey: string } {
  const meta = getSportMetadata(type);
  return GROUPED_CATEGORIES.includes(meta.category)
    ? {key: meta.category, labelKey: `sports.categories.${meta.category}`}
    : {key: type, labelKey: meta.labelKey};
}

/**
 * Sport le plus pratiqué en temps écoulé, parmi ceux qui ont une distance
 * (comparer des km de course et de vélo, ou chercher la plus longue sortie d'une séance de muscu, n'a pas de sens).
 */
function pickFocus(list: Activity[]): { focus: RecapFocus; activities: Activity[] } | null {
  const groups = new Map<string, { labelKey: string; time: number; activities: Activity[]; types: Map<string, number> }>();
  for (const a of list) {
    if (!(a.distance > 0)) continue;
    const type = a.sport_type || a.type;
    const {key, labelKey} = focusKey(type);
    const g = groups.get(key) ?? {labelKey, time: 0, activities: [] as Activity[], types: new Map<string, number>()};
    const time = a.elapsed_time || a.moving_time || 0;
    g.time += time;
    g.activities.push(a);
    g.types.set(type, (g.types.get(type) ?? 0) + time);
    groups.set(key, g);
  }
  const best = [...groups.entries()].sort((a, b) => b[1].time - a[1].time)[0];
  if (!best) return null;
  const [key, g] = best;
  const icon = [...g.types.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return {focus: {key, labelKey: g.labelKey, icon, count: g.activities.length}, activities: g.activities};
}

export function yearRecap(activities: Activity[], year: number): YearRecap {
  const list = activities.filter(a => new Date(a.start_date).getFullYear() === year);
  const picked = pickFocus(list);
  const focused = picked?.activities ?? [];

  const months = new Array(12).fill(0);
  focused.forEach(a => months[new Date(a.start_date).getMonth()] += a.distance || 0);
  const bestMonthIndex = months.indexOf(Math.max(...months));

  const sports = new Map<string, RecapSport>();
  for (const a of list) {
    const type = a.sport_type || a.type;
    const entry = sports.get(type) ?? {type, labelKey: getSportMetadata(type).labelKey, count: 0, distance: 0, time: 0};
    entry.count++;
    entry.distance += a.distance || 0;
    entry.time += a.elapsed_time || a.moving_time || 0;
    sports.set(type, entry);
  }

  const max = (key: 'distance' | 'total_elevation_gain') =>
    focused.reduce<Activity | null>((best, a) => (a[key] || 0) > (best?.[key] || 0) ? a : best, null);

  const all = totals(list);
  return {
    year,
    ...totals(focused),
    count: all.count,
    all,
    focus: picked?.focus ?? null,
    activeDays: new Set(list.map(a => dayKey(a.start_date))).size,
    longestStreak: longestStreak(list),
    bestMonth: months[bestMonthIndex] > 0 ? {month: bestMonthIndex, distance: months[bestMonthIndex]} : null,
    months,
    sports: [...sports.values()].sort((a, b) => b.time - a.time),
    longest: max('distance'),
    biggestClimb: max('total_elevation_gain')
  };
}
