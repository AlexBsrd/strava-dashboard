import {TranslateModule, TranslateService} from '@ngx-translate/core';
import {Component, ElementRef, Input, OnChanges, SimpleChanges, ViewChild, inject} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {Activity} from '../../models/activity';
import {
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  ScatterController,
  Title,
  Tooltip
} from 'chart.js';
import zoomPlugin from 'chartjs-plugin-zoom';
import {FullscreenService} from "../../services/fullscreen.service";

Chart.register(
  LinearScale,
  CategoryScale,
  ScatterController,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  zoomPlugin
);
// Gris lisible sur fond clair comme sur fond sombre
Chart.defaults.color = '#7d8087';

interface ScatterPoint {
  x: number;
  y: number;
  date: Date;
  name: string;
}

@Component({
  selector: 'app-pace-scatter',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
  templateUrl: './pace-scatter.component.html',
  styleUrls: ['./pace-scatter.component.css']
})
export class PaceScatterComponent implements OnChanges {
  @Input() activities: Activity[] = [];

  /** Sport imposé par la page ; sans lui, la carte affiche son propre choix */
  @Input() sport?: string;

  selectedActivityType = 'Run';
  // ponytail: Chart<any> — les configs mixtes line/scatter ne passent pas le générique strict de chart.js
  chart: Chart<any> | null = null;

  activityTypes: string[] = ['Run', 'Ride', 'Walk/Hike'];
  @ViewChild('chartContainer') chartContainer!: ElementRef;
  isFullscreen$;

  private translateService = inject(TranslateService);

  constructor(
    private fullscreenService: FullscreenService
  ) {
    this.isFullscreen$ = this.fullscreenService.isFullscreen$;
  }

  toggleFullscreen() {
    if (this.chartContainer) {
      this.fullscreenService.toggleFullscreen(this.chartContainer.nativeElement);
    }
  }

  ngOnChanges(changes: SimpleChanges) {
    if (this.sport) {
      this.selectedActivityType = this.sport;
    }
    if ((changes['activities'] || changes['sport']) && this.activities) {
      this.updateChart();
    }
  }

  onActivityTypeChange(value: string) {
    this.selectedActivityType = value;
    this.updateChart();
  }

  zoomIn() {
    if (this.chart) {
      this.chart.zoom(1.2);
    }
  }

  zoomOut() {
    if (this.chart) {
      this.chart.zoom(0.8);
    }
  }

  resetZoom() {
    if (this.chart) {
      this.chart.resetZoom();
    }
  }

  private roundDistance(distance: number): number {
    return Math.round(distance * 10) / 10;
  }

  private getFilteredActivities(): Activity[] {
    if (!this.activities) return [];

    let filteredActivities = [...this.activities];

    switch (this.selectedActivityType) {
      case 'Run':
        filteredActivities = filteredActivities.filter(a => a.type.includes('Run'));
        break;
      case 'Ride':
        filteredActivities = filteredActivities.filter(a => a.type.includes('Ride'));
        break;
      case 'Walk/Hike':
        filteredActivities = filteredActivities.filter(a => a.type.includes('Hike') || a.type.includes('Walk'));
        break;
    }

    return filteredActivities.sort((a, b) =>
      new Date(a.start_date).getTime() - new Date(b.start_date).getTime()
    );
  }

  private convertSpeedToPace(speedKmh: number): number {
    return 60 / speedKmh;
  }

  private formatPace(minutesPerKm: number): string {
    const minutes = Math.floor(minutesPerKm);
    const seconds = Math.round((minutesPerKm - minutes) * 60);
    return `${minutes}'${seconds.toString().padStart(2, '0')}"`;
  }

  private calculateTrendLine(points: ScatterPoint[]): { slope: number; intercept: number } {
    const n = points.length;
    if (n < 2) return {slope: 0, intercept: 0};

    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;

    points.forEach(point => {
      sumX += point.x;
      sumY += point.y;
      sumXY += point.x * point.y;
      sumXX += point.x * point.x;
    });

    const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;

    return {slope, intercept};
  }

  private generateTrendLineData(points: ScatterPoint[]): ScatterPoint[] {
    if (points.length < 2) return [];

    const {slope, intercept} = this.calculateTrendLine(points);
    const minX = Math.min(...points.map(p => p.x));
    const maxX = Math.max(...points.map(p => p.x));

    return [
      {x: minX, y: slope * minX + intercept, date: new Date(), name: 'Trend'},
      {x: maxX, y: slope * maxX + intercept, date: new Date(), name: 'Trend'}
    ];
  }

  private updateChart() {
    const canvas = document.getElementById('paceScatterChart') as HTMLCanvasElement;
    if (!canvas) return;

    if (this.chart) {
      this.chart.destroy();
    }

    const filteredActivities = this.getFilteredActivities();
    const scatterData: ScatterPoint[] = filteredActivities.map(activity => ({
      x: this.roundDistance(activity.distance),
      y: this.selectedActivityType === 'Ride' ? activity.average_speed : this.convertSpeedToPace(activity.average_speed),
      date: new Date(activity.start_date),
      name: activity.name
    }));

    const trendLineData = this.generateTrendLineData(scatterData);
    const t = (key: string) => this.translateService.instant(key);
    const locale = this.translateService.currentLang === 'en' ? 'en-US' : 'fr-FR';
    const yAxisLabel = t(this.selectedActivityType === 'Ride' ? 'chart.metrics.speed' : 'chart.axis_pace');

    const minX = 0; // Minimum pour éviter les négatifs
    const maxX = Math.max(...scatterData.map(point => point.x)) + 1; // Ajoutez une marge

    this.chart = new Chart(canvas, {
      type: 'scatter',
      data: {
        datasets: [
          {
            label: this.selectedActivityType,
            data: scatterData,
            backgroundColor: 'rgba(252, 82, 0, 0.7)',
            borderColor: '#fc5200',
            borderWidth: 1,
            pointRadius: 4,
            pointHoverRadius: 6,
          },
          {
            label: t('chart.trend'),
            data: trendLineData,
            type: 'line',
            borderColor: '#8b8f97',
            borderWidth: 2,
            pointRadius: 0,
            fill: false
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: {
            title: {
              display: true,
              text: t('chart.axis_distance'),
            },
            min: minX,
            max: maxX,
          },
          y: {
            title: {
              display: true,
              text: yAxisLabel,
            },
            reverse: this.selectedActivityType === 'Ride', // Vitesse non inversée, allure inversée
            ticks: {
              callback: (value: any) => {
                if (this.selectedActivityType === 'Ride') {
                  return `${value} km/h`;
                } else {
                  return value % 1 === 0 ? this.formatPace(Number(value)) : '';
                }
              }
            }
          }
        },
        plugins: {
          tooltip: {
            enabled: true,
            callbacks: {
              label: (context: any) => {
                if (context.datasetIndex === 1) return '';

                const point = scatterData[context.dataIndex];
                let label = `${point.name}\n`;
                label += `${t('metrics.short_labels.distance')}: ${point.x.toFixed(1)} km\n`;

                if (this.selectedActivityType === 'Ride') {
                  label += `${t('metrics.short_labels.speed')}: ${point.y.toFixed(1)} km/h`;
                } else {
                  label += `${t('metrics.short_labels.pace')}: ${this.formatPace(point.y)}/km`;
                }
                label += `\n${t('chart.date')}: ${point.date.toLocaleDateString(locale)}`;
                return label;
              }
            }
          },
          zoom: {
            pan: {
              enabled: true,
              mode: 'xy',
            },
            zoom: {
              wheel: {
                enabled: true,
              },
              pinch: {
                enabled: true
              },
              mode: 'xy',
            },
            // Ni zoom arrière ni déplacement au-delà des données (pas de distances ou d'allures négatives)
            limits: {
              x: {min: 'original', max: 'original'},
              y: {min: 'original', max: 'original'}
            }
          }
        }
      }
    });
  }


}
