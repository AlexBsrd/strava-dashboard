import {AfterViewInit, Component, ElementRef, inject, Input, OnChanges, OnDestroy, ViewChild} from '@angular/core';
import {TranslateModule, TranslateService} from '@ngx-translate/core';
import {Chart, ChartConfiguration, registerables} from 'chart.js';
import {Activity} from '../../models/activity';
import {ComparisonPeriod} from '../../types/comparison';
import {SportGroup} from '../../types/sport-config';
import {ComparisonService} from '../../services/comparison.service';
import {comparisonCurve, CurveMetric} from '../../utils/comparison-curve';
import {formatHours, formatNumber, localeOf} from '../../utils/format';
import {formatPace, usesPace} from '../../utils/pace';

Chart.register(...registerables);

const HOUR_STEPS = [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, Infinity];

/** Les deux périodes superposées jour par jour, chacune depuis son premier jour */
@Component({
  selector: 'app-comparison-chart',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './comparison-chart.component.html',
  styleUrls: ['./comparison-chart.component.css']
})
export class ComparisonChartComponent implements OnChanges, AfterViewInit, OnDestroy {
  @ViewChild('canvas') private canvas?: ElementRef<HTMLCanvasElement>;

  @Input({required: true}) group!: SportGroup;
  @Input({required: true}) period1!: ComparisonPeriod;
  @Input({required: true}) period2!: ComparisonPeriod;
  @Input() activities1: Activity[] = [];
  @Input() activities2: Activity[] = [];

  metrics: CurveMetric[] = [];
  metric: CurveMetric = 'distance';
  pace = false;

  private chart?: Chart;
  private translate = inject(TranslateService);
  private comparisonService = inject(ComparisonService);

  ngOnChanges(): void {
    this.pace = this.group.types.length > 0 && this.group.types.every(usesPace);
    const hasDistance = [...this.activities1, ...this.activities2].some(activity => activity.distance > 0);
    this.metrics = hasDistance ? ['distance', 'time', 'speed', 'elevation'] : ['time'];
    if (!this.metrics.includes(this.metric)) {
      this.metric = this.metrics[0];
    }
    this.draw();
  }

  ngAfterViewInit(): void {
    this.draw();
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }

  select(metric: CurveMetric): void {
    this.metric = metric;
    this.draw();
  }

  labelKey(metric: CurveMetric): string {
    return `metrics.short_labels.${metric === 'speed' && this.pace ? 'pace' : metric}`;
  }

  private draw(): void {
    if (!this.canvas) return;
    this.chart?.destroy();

    const color = (name: string) => getComputedStyle(this.canvas!.nativeElement).getPropertyValue(name).trim();
    const series = [
      {period: this.period2, activities: this.activities2, color: color('--primary-500'), width: 3},
      {period: this.period1, activities: this.activities1, color: color('--series-before'), width: 2}
    ];
    const datasets = series.map(({period, activities, color, width}) => ({
      label: this.comparisonService.periodName(period),
      data: comparisonCurve(activities, period, this.metric),
      borderColor: color,
      backgroundColor: color,
      borderWidth: width,
      pointRadius: 0,
      pointHoverRadius: 5,
      pointHitRadius: 12
    }));
    const days = Math.max(...datasets.map(dataset => dataset.data.length));
    const maxHours = Math.max(...datasets.flatMap(dataset => dataset.data.map(value => value ?? 0))) / 3600;
    const grid = 'rgba(125, 128, 135, 0.2)';

    const config: ChartConfiguration<'line', (number | null)[], number> = {
      type: 'line',
      data: {labels: Array.from({length: days}, (_, index) => index), datasets},
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        color: '#7d8087',
        interaction: {mode: 'index', intersect: false},
        plugins: {
          legend: {align: 'start', labels: {usePointStyle: true, pointStyle: 'circle', boxHeight: 7, padding: 18}},
          tooltip: {
            padding: 12,
            usePointStyle: true,
            callbacks: {
              title: () => '',
              label: ({datasetIndex, dataIndex, parsed}) =>
                ` ${this.date(series[datasetIndex].period, dataIndex, true)} : ${this.format(parsed.y)}`
            }
          }
        },
        scales: {
          x: {
            grid: {display: false},
            border: {color: grid},
            ticks: {
              color: '#7d8087', maxRotation: 0, autoSkipPadding: 24,
              callback: index => this.date(this.period2, Number(index))
            }
          },
          y: {
            beginAtZero: this.metric !== 'speed',
            grid: {color: grid},
            border: {display: false},
            ticks: {
              color: '#7d8087', maxTicksLimit: 6,
              // Graduations en heures rondes
              stepSize: this.metric === 'time' ? HOUR_STEPS.find(step => maxHours / step <= 5)! * 3600 : undefined,
              callback: value => this.format(Number(value))
            }
          }
        }
      }
    };
    this.chart = new Chart(this.canvas.nativeElement, config);
  }

  /** Date du n-ième jour d'une période */
  private date(period: ComparisonPeriod, index: number, withYear = false): string {
    const {startDate: start} = period;
    return new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
      .toLocaleDateString(localeOf(this.translate.currentLang), {
        day: 'numeric', month: 'short', year: withYear ? 'numeric' : undefined
      });
  }

  private format(value: number | null): string {
    if (value === null) return '–';
    const number = (digits?: number) => formatNumber(value, this.translate.currentLang, digits);
    switch (this.metric) {
      case 'distance': return `${number()} km`;
      case 'time': return formatHours(value);
      case 'elevation': return `${number(0)} m`;
      case 'speed': return this.pace ? `${formatPace(value)}/km` : `${number(1)} km/h`;
    }
  }
}
