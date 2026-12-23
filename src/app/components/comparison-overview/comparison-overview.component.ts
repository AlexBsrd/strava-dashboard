import {Component, inject, Input} from '@angular/core';
import {TranslateModule, TranslateService} from '@ngx-translate/core';
import {ComparisonPeriod, StatDelta, StatsComparison} from '../../types/comparison';
import {ALL_METRICS, SportGroup} from '../../types/sport-config';
import {ComparisonService} from '../../services/comparison.service';
import {Stats} from '../../models/stats';
import {formatHours, formatNumber} from '../../utils/format';
import {formatPace, usesPace} from '../../utils/pace';

interface ComparedFigure {
  labelKey: string;
  value: string;
  unit: string;
  previous: string;
  delta: string;
  trend: StatDelta['trend'];
}

/** Un sport sur deux périodes : les deux grands chiffres, puis chaque repère et son écart */
@Component({
  selector: 'app-comparison-overview',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './comparison-overview.component.html',
  styleUrls: ['./comparison-overview.component.css']
})
export class ComparisonOverviewComponent {
  @Input({required: true}) group!: SportGroup;
  @Input({required: true}) comparison!: StatsComparison;
  @Input({required: true}) period1!: ComparisonPeriod;
  @Input({required: true}) period2!: ComparisonPeriod;

  private translate = inject(TranslateService);
  private comparisonService = inject(ComparisonService);

  get hasDistance(): boolean {
    return this.comparison.period1Stats.totalDistance > 0 || this.comparison.period2Stats.totalDistance > 0;
  }

  /** La période récente d'abord, en grand */
  get sides() {
    return [
      {period: this.period2, stats: this.comparison.period2Stats, current: true},
      {period: this.period1, stats: this.comparison.period1Stats, current: false}
    ].map(({period, stats, current}) => ({
      current,
      name: this.comparisonService.periodName(period),
      dates: this.comparisonService.formatPeriodLabel(period),
      value: this.hasDistance ? this.num(stats.totalDistance) : formatHours(stats.totalMovingTime)
    }));
  }

  /** Écart sur le grand chiffre */
  get headline(): Pick<ComparedFigure, 'delta' | 'trend'> {
    const key = this.hasDistance ? 'totalDistance' : 'totalMovingTime';
    const delta = this.comparison.deltas[key];
    return {delta: this.delta(this.comparison.period1Stats[key], delta), trend: delta.trend};
  }

  get figures(): ComparedFigure[] {
    const {deltas, period1Stats: before, period2Stats: after} = this.comparison;
    const visible = this.group.visibleMetrics ?? ALL_METRICS;
    const figure = (key: keyof Stats, labelKey: string, unit: string, format: (value: number) => string) => ({
      labelKey, unit,
      value: format(after[key]),
      previous: format(before[key]),
      delta: this.delta(before[key], deltas[key]),
      trend: deltas[key].trend
    });
    const whole = (value: number) => this.num(value, 0);
    const oneDecimal = (value: number) => this.num(value, 1);
    const pace = this.group.types.length > 0 && this.group.types.every(usesPace);

    const figures: ComparedFigure[] = [];
    // Sans distance, le temps est déjà le grand chiffre
    if (this.hasDistance && visible.includes('totalElapsedTime')) {
      figures.push(figure('totalMovingTime', 'metrics.labels.movingTime', '', formatHours));
    }
    figures.push(figure('numberOfActivities', 'metrics.labels.numberOfActivities', '', whole));
    if (this.hasDistance && visible.includes('averageSpeed')) {
      figures.push(pace
        ? figure('averageSpeed', 'metrics.labels.averagePace', '/km', formatPace)
        : figure('averageSpeed', 'metrics.labels.averageSpeed', 'km/h', oneDecimal));
    }
    if (this.hasDistance && visible.includes('averageDistance')) {
      figures.push(figure('averageDistance', 'metrics.labels.averageDistance', 'km', oneDecimal));
    }
    if (visible.includes('totalElevation') && (before.totalElevation > 0 || after.totalElevation > 0)) {
      figures.push(figure('totalElevation', 'metrics.labels.totalElevation', 'm', whole));
    }
    if (visible.includes('averageElevation') && (before.averageElevation > 0 || after.averageElevation > 0)) {
      figures.push(figure('averageElevation', 'metrics.labels.averageElevation', 'm', whole));
    }
    return figures;
  }

  private num(value: number, digits?: number): string {
    return formatNumber(value, this.translate.currentLang, digits);
  }

  /** « +12 % » ; vide quand il n'y a rien à quoi comparer */
  private delta(before: number, {percentage, trend}: StatDelta): string {
    if (!(before > 0)) return '';
    if (trend === 'stable') return '=';
    const space = this.translate.currentLang === 'en' ? '' : '\u00a0';
    return `${percentage > 0 ? '+' : '\u2212'}${this.num(Math.abs(percentage), 0)}${space}%`;
  }
}
