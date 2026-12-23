import {Component, inject, Input, OnChanges} from '@angular/core';
import {RouterLink} from '@angular/router';
import {TranslateModule, TranslateService} from '@ngx-translate/core';
import {Activity} from '../../models/activity';
import {GoalProgress} from '../../models/goal';
import {Stats} from '../../models/stats';
import {PerformanceService} from '../../services/performance.service';
import {getYearFromPeriod, isYearPeriod, PeriodType} from '../../types/period';
import {ALL_METRICS, getSportMetadata, SportGroup} from '../../types/sport-config';
import {formatHours, formatNumber, localeOf} from '../../utils/format';
import {formatPace, usesPace} from '../../utils/pace';
import {IconComponent} from '../icon/icon.component';
import {ShareModalComponent} from '../share-modal/share-modal.component';
import {VolumeChartComponent} from '../volume-chart/volume-chart.component';

interface Figure {
  value: string;
  unit: string;
  labelKey: string;
}

interface BestEntry {
  labelKey: string;
  value: string;
  unit: string;
  name: string;
  date: Date;
}

/** Catégories qui ont leur propre phrase (« Tu as couru ») ; les autres prennent la phrase générique */
const VERB_CATEGORIES = ['running', 'cycling', 'walking'];

/** Un sport sur une période : le grand chiffre, les repères, l'objectif, le graphique et les sorties */
@Component({
  selector: 'app-sport-overview',
  standalone: true,
  imports: [RouterLink, TranslateModule, IconComponent, ShareModalComponent, VolumeChartComponent],
  templateUrl: './sport-overview.component.html',
  styleUrls: ['./sport-overview.component.css']
})
export class SportOverviewComponent implements OnChanges {
  @Input({required: true}) group!: SportGroup;
  @Input({required: true}) stats!: Stats;
  @Input() activities: Activity[] = [];
  @Input() period: PeriodType = 'current_year';
  @Input() goals: GoalProgress[] = [];

  recent: Activity[] = [];
  best: BestEntry[] = [];
  figures: Figure[] = [];
  goal: GoalProgress | null = null;
  pace = false;
  hasDistance = false;
  isRunning = false;
  shareOpen = false;

  private performance = inject(PerformanceService);
  private translate = inject(TranslateService);

  ngOnChanges(): void {
    this.pace = this.group.types.length > 0 && this.group.types.every(usesPace);
    this.hasDistance = this.activities.length > 0
      ? this.stats.totalDistance > 0
      : this.group.types.some(type => getSportMetadata(type).hasDistance);
    this.isRunning = this.category === 'running';
    this.recent = [...this.activities]
      .sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime())
      .slice(0, 5);
    this.goal = this.pickGoal();
    this.best = this.isRunning ? this.bestPaces() : this.bestOutings();
    this.figures = this.buildFigures();
  }

  /** Catégorie commune à tous les types du groupe, null si le groupe mélange les genres */
  private get category(): string | null {
    const categories = new Set(this.group.types.map(type => getSportMetadata(type).category));
    return categories.size === 1 ? [...categories][0] : null;
  }

  get verbKey(): string {
    if (!this.hasDistance) return 'overview.verbs.time';
    const category = this.category ?? '';
    return `overview.verbs.${VERB_CATEGORIES.includes(category) ? category : 'other'}`;
  }

  /** « en 2026 », « ces 30 derniers jours » */
  get periodLabel(): string {
    if (this.period === 'week' || this.period === 'month') {
      return this.translate.instant(`overview.during.${this.period}`);
    }
    const year = getYearFromPeriod(this.period) ?? new Date().getFullYear();
    return this.translate.instant('overview.during.year', {year});
  }

  get heroValue(): string {
    return this.hasDistance ? this.num(this.stats.totalDistance) : formatHours(this.stats.totalMovingTime);
  }

  get goalRemaining(): string {
    const {goal, remaining} = this.goal!;
    if (goal.type === 'distance') return `${this.num(remaining)} km`;
    if (goal.type === 'time') return formatHours(remaining);
    const count = Math.ceil(remaining);
    return `${count} ${this.translate.instant(count > 1 ? 'highlights.week.activities' : 'highlights.week.activity')}`;
  }

  num(value: number, digits?: number): string {
    return formatNumber(value, this.translate.currentLang, digits);
  }

  day(date: Date | string): string {
    const d = new Date(date);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleDateString(localeOf(this.translate.currentLang), {
      weekday: sameYear ? 'long' : undefined, day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric'
    });
  }

  /** Deuxième chiffre d'une sortie : l'allure, la vitesse, ou rien pour une séance sans distance */
  speed(activity: Activity): string {
    if (!(activity.distance > 0)) return '';
    return this.pace ? `${formatPace(activity.average_speed)}/km` : `${this.num(activity.average_speed, 1)} km/h`;
  }

  amount(activity: Activity): string {
    return activity.distance > 0 ? `${this.num(activity.distance, 1)} km` : formatHours(activity.moving_time);
  }

  private buildFigures(): Figure[] {
    const visible = this.group.visibleMetrics ?? ALL_METRICS;
    const {stats} = this;
    const figures: Figure[] = [];
    // Sans distance, le temps est déjà le grand chiffre
    if (this.hasDistance && visible.includes('totalElapsedTime')) {
      figures.push({value: formatHours(stats.totalMovingTime), unit: '', labelKey: 'overview.figures.moving'});
    }
    if (this.hasDistance && visible.includes('averageSpeed')) {
      figures.push(this.pace
        ? {value: formatPace(stats.averageSpeed), unit: '/km', labelKey: 'overview.figures.pace'}
        : {value: this.num(stats.averageSpeed, 1), unit: 'km/h', labelKey: 'overview.figures.speed'});
    }
    if (visible.includes('totalElevation') && stats.totalElevation > 0) {
      figures.push({value: this.num(stats.totalElevation, 0), unit: 'm', labelKey: 'overview.figures.elevation'});
    }
    figures.push({
      value: this.num(stats.numberOfActivities, 0), unit: '',
      labelKey: stats.numberOfActivities > 1 ? 'highlights.week.activities' : 'highlights.week.activity'
    });
    if (this.hasDistance && visible.includes('averageDistance')) {
      figures.push({value: this.num(stats.averageDistance, 1), unit: 'km', labelKey: 'overview.figures.per_outing'});
    }
    if (visible.includes('averageElevation') && stats.averageElevation > 0) {
      figures.push({
        value: this.num(stats.averageElevation, 0), unit: 'm', labelKey: 'overview.figures.elevation_per_outing'
      });
    }
    return figures;
  }

  /** Objectif en cours de ce sport : celui de la période affichée d'abord, sinon le plus avancé */
  private pickGoal(): GoalProgress | null {
    const span = this.period === 'week' || this.period === 'month' ? this.period : 'year';
    const isPastYear = isYearPeriod(this.period) && getYearFromPeriod(this.period) !== new Date().getFullYear();
    if (isPastYear) return null;
    return this.goals
      .filter(({goal, isCompleted}) => !isCompleted &&
        (!goal.sportTypes?.length || goal.sportTypes.some(type => this.group.types.includes(type))))
      .sort((a, b) =>
        Number(b.goal.period === span) - Number(a.goal.period === span) || b.percentage - a.percentage)[0] ?? null;
  }

  private bestPaces(): BestEntry[] {
    const {fiveKm, tenKm, semi, marathon} = this.performance.analyzePerformances(this.activities).bestRaces;
    return ([['5km', fiveKm], ['10km', tenKm], ['half', semi], ['marathon', marathon]] as const)
      .filter(([, record]) => record.value > 0)
      .map(([key, record]) => ({
        labelKey: `overview.best.${key}`,
        value: formatPace(record.value),
        unit: '/km',
        name: record.activityName,
        date: record.date
      }));
  }

  private bestOutings(): BestEntry[] {
    const max = (key: 'distance' | 'total_elevation_gain' | 'average_speed' | 'moving_time') =>
      this.activities.reduce<Activity | null>((top, a) => (a[key] || 0) > (top?.[key] || 0) ? a : top, null);
    const entry = (labelKey: string, activity: Activity | null, value: string, unit: string): BestEntry[] =>
      activity ? [{labelKey: `overview.best.${labelKey}`, value, unit, name: activity.name, date: activity.start_date}] : [];

    const longest = max('distance');
    if (!longest) {
      const session = max('moving_time');
      return entry('session', session, formatHours(session?.moving_time ?? 0), '');
    }
    const climb = max('total_elevation_gain');
    const fastest = max('average_speed');
    return [
      ...entry('longest', longest, this.num(longest.distance, 1), 'km'),
      ...entry('climb', climb, this.num(climb?.total_elevation_gain ?? 0, 0), 'm'),
      ...entry('fastest', fastest,
        this.pace ? formatPace(fastest?.average_speed ?? 0) : this.num(fastest?.average_speed ?? 0, 1),
        this.pace ? '/km' : 'km/h')
    ];
  }
}
