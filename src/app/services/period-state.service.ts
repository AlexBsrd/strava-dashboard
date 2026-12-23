import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { PeriodType } from '../types/period';

/** Période choisie, commune à l'accueil et à la page Activités */
@Injectable({
  providedIn: 'root'
})
export class PeriodStateService {
  private dashboardPeriod = new BehaviorSubject<PeriodType>('current_year');
  dashboardPeriod$ = this.dashboardPeriod.asObservable();

  setDashboardPeriod(period: PeriodType): void {
    this.dashboardPeriod.next(period);
  }

  getDashboardPeriod(): PeriodType {
    return this.dashboardPeriod.value;
  }
}
