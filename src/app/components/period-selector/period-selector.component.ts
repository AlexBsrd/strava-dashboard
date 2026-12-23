import {Component, inject} from '@angular/core';
import {AsyncPipe} from '@angular/common';
import {TranslateModule} from '@ngx-translate/core';
import {PeriodStateService} from '../../services/period-state.service';
import {PeriodType} from '../../types/period';

/** Choix de la période, partagé par le tableau de bord et les activités */
@Component({
  selector: 'app-period-selector',
  standalone: true,
  imports: [AsyncPipe, TranslateModule],
  templateUrl: './period-selector.component.html',
  styleUrls: ['./period-selector.component.css']
})
export class PeriodSelectorComponent {
  private periodState = inject(PeriodStateService);

  readonly period$ = this.periodState.dashboardPeriod$;
  readonly currentYear = new Date().getFullYear();
  readonly pastYears = Array.from({length: Math.max(0, this.currentYear - 2020)}, (_, i) => this.currentYear - 1 - i);

  select(period: PeriodType): void {
    this.periodState.setDashboardPeriod(period);
  }

  isCurrentYear(period: PeriodType | null): boolean {
    return period === 'current_year' || period === String(this.currentYear);
  }

  isPastYear(period: PeriodType | null): boolean {
    return this.pastYears.some(year => String(year) === period);
  }
}
