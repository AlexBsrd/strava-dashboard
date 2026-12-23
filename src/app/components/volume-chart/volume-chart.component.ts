import {Component, inject, Input, OnChanges} from '@angular/core';
import {TranslateModule, TranslateService} from '@ngx-translate/core';
import {Activity} from '../../models/activity';
import {PeriodType} from '../../types/period';
import {formatHours, formatNumber, localeOf} from '../../utils/format';
import {Volume, VolumeBucket, volumeByPeriod} from '../../utils/volume';

/** Barres de distance (ou de temps) par jour ou par mois ; la plus grosse est mise en avant */
@Component({
  selector: 'app-volume-chart',
  standalone: true,
  imports: [TranslateModule],
  templateUrl: './volume-chart.component.html',
  styleUrls: ['./volume-chart.component.css']
})
export class VolumeChartComponent implements OnChanges {
  @Input() activities: Activity[] = [];
  @Input() period: PeriodType = 'current_year';
  @Input() metric: 'distance' | 'time' = 'distance';

  volume!: Volume;

  private translate = inject(TranslateService);

  ngOnChanges(): void {
    this.volume = volumeByPeriod(this.activities, this.period, activity =>
      this.metric === 'distance' ? activity.distance : activity.moving_time);
  }

  /** Trop de barres pour écrire tous les chiffres : seule la meilleure garde le sien, les autres au survol */
  get dense(): boolean {
    return this.volume.buckets.length > 12;
  }

  get title(): string {
    const best = this.volume.buckets[this.volume.best];
    const locale = localeOf(this.translate.currentLang);
    if (this.volume.unit === 'day') {
      const day = best.start.toLocaleDateString(locale, {weekday: 'long', day: 'numeric', month: 'long'});
      return this.translate.instant('overview.chart.best_day', {day});
    }
    const month = best.start.toLocaleDateString(locale, {month: 'long'});
    const now = new Date();
    const ongoing = best.start.getFullYear() === now.getFullYear() && best.start.getMonth() === now.getMonth();
    return this.translate.instant(ongoing ? 'overview.chart.best_month_ongoing' : 'overview.chart.best_month', {
      month: month.charAt(0).toUpperCase() + month.slice(1)
    });
  }

  height(bucket: VolumeBucket): number {
    return bucket.value / this.volume.buckets[this.volume.best].value * 100;
  }

  value(bucket: VolumeBucket): string {
    return this.metric === 'distance'
      ? formatNumber(bucket.value, this.translate.currentLang)
      : formatHours(bucket.value);
  }

  shortLabel(bucket: VolumeBucket): string {
    const locale = localeOf(this.translate.currentLang);
    return this.volume.unit === 'month'
      ? bucket.start.toLocaleDateString(locale, {month: 'narrow'})
      : this.dense
        ? String(bucket.start.getDate())
        : bucket.start.toLocaleDateString(locale, {weekday: 'short'}).replace('.', '');
  }

  fullLabel(bucket: VolumeBucket): string {
    const options: Intl.DateTimeFormatOptions = this.volume.unit === 'month'
      ? {month: 'long', year: 'numeric'}
      : {weekday: 'long', day: 'numeric', month: 'long'};
    const unit = this.metric === 'distance' ? ' km' : '';
    const separator = this.translate.currentLang === 'en' ? ': ' : ' : ';
    return `${bucket.start.toLocaleDateString(localeOf(this.translate.currentLang), options)}${separator}${this.value(bucket)}${unit}`;
  }
}
