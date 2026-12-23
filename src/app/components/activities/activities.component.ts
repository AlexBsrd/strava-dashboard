import {ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, OnInit, OnDestroy} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Subject} from 'rxjs';
import {takeUntil} from 'rxjs/operators';
import {TranslateModule, TranslateService} from '@ngx-translate/core';
import {StravaService} from '../../services/strava.service';
import {PeriodStateService} from '../../services/period-state.service';
import {Activity} from '../../models/activity';
import {SpinnerComponent} from '../spinner/spinner.component';
import {IconComponent} from "../icon/icon.component";
import {PeriodSelectorComponent} from "../period-selector/period-selector.component";
import {sportIcon} from "../../utils/share-image";
import {PeriodType} from "../../types/period";
import {getSportMetadata} from "../../types/sport-config";
import {formatPace, usesPace} from "../../utils/pace";
import {formatNumber, localeOf} from "../../utils/format";

/** Une ligne prête à afficher : tout est calculé une fois au chargement, jamais pendant le défilement */
interface ActivityRow {
  id: number;
  name: string;
  searchName: string;
  sport: string;
  labelKey: string;
  icon: string;
  day: string;
  time: string;
  /** Durée totale, pauses comprises, au survol de la durée */
  elapsed: string;
  figures: { labelKey: string; value: string; unit: string }[];
}

interface ActivityDay {
  key: string;
  label: string;
  rows: ActivityRow[];
}

@Component({
  selector: 'app-activities',
  standalone: true,
  imports: [
    FormsModule,
    TranslateModule,
    SpinnerComponent,
    IconComponent,
    PeriodSelectorComponent
  ],
  templateUrl: './activities.component.html',
  styleUrls: ['./activities.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ActivitiesComponent implements OnInit, OnDestroy {
  activities: Activity[] = [];
  days: ActivityDay[] = [];
  isLoading = false;
  error: string | null = null;
  selectedPeriod: PeriodType = 'current_year';
  searchTerm = '';
  sportFilter = '';
  availableSports: string[] = [];

  private rows: ActivityRow[] = [];
  private changeDetector = inject(ChangeDetectorRef);
  private destroy$ = new Subject<void>();

  constructor(
    private stravaService: StravaService,
    private periodStateService: PeriodStateService,
    private translateService: TranslateService
  ) {
  }

  ngOnInit() {
    // S'abonner aux changements de période
    this.periodStateService.dashboardPeriod$
      .pipe(takeUntil(this.destroy$))
      .subscribe((period: PeriodType) => {
        this.selectedPeriod = period;
        this.loadActivities();
      });

    // Dates et nombres dépendent de la langue
    this.translateService.onLangChange
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.showActivities(this.activities));
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  sportKey(sportType: string): string {
    return getSportMetadata(sportType).labelKey;
  }

  /** Filtre la période chargée par nom (sans tenir compte des accents ni de la casse) et par sport */
  applyFilters(): void {
    const term = normalize(this.searchTerm.trim());
    const dayFormat = new Intl.DateTimeFormat(this.locale, {weekday: 'long', day: 'numeric', month: 'long'});
    const days: ActivityDay[] = [];
    for (const row of this.rows) {
      if (this.sportFilter && row.sport !== this.sportFilter || term && !row.searchName.includes(term)) continue;
      if (days.at(-1)?.key !== row.day) {
        days.push({key: row.day, label: dayFormat.format(new Date(`${row.day}T00:00`)), rows: []});
      }
      days.at(-1)!.rows.push(row);
    }
    this.days = days;
  }

  private get locale(): string {
    return localeOf(this.translateService.currentLang);
  }

  private loadActivities() {
    this.changeDetector.markForCheck();
    this.isLoading = true;
    this.error = null;

    this.stravaService.getActivities(this.selectedPeriod).subscribe({
      next: (activities) => {
        this.showActivities(activities);
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error loading activities:', error);
        this.isLoading = false;
        this.error = this.translateService.instant('errors.loading_error.title');
        this.changeDetector.markForCheck();
      }
    });
  }

  private showActivities(activities: Activity[]) {
    this.activities = activities;
    this.availableSports = [...new Set(activities.map(a => a.sport_type || a.type))].sort();
    if (!this.availableSports.includes(this.sportFilter)) {
      this.sportFilter = '';
    }

    // Un seul formateur pour toutes les lignes : en créer un par date coûte cher
    const time = new Intl.DateTimeFormat(this.locale, {hour: '2-digit', minute: '2-digit'});
    this.rows = activities
      .map(activity => ({activity, start: new Date(activity.start_date)}))
      .sort((a, b) => b.start.getTime() - a.start.getTime())
      .map(({activity, start}) => this.toRow(activity, start, time));
    this.applyFilters();
    this.changeDetector.markForCheck();
  }

  private toRow(activity: Activity, start: Date, time: Intl.DateTimeFormat): ActivityRow {
    const sport = activity.sport_type || activity.type;
    const metadata = getSportMetadata(sport);
    const figure = (key: string, value: string, unit = '') =>
      ({labelKey: `activities.table.${key}`, value, unit});
    const number = (value: number, digits: number) =>
      formatNumber(value, this.translateService.currentLang, digits);

    return {
      id: activity.id,
      name: activity.name,
      searchName: normalize(activity.name),
      sport,
      labelKey: metadata.labelKey,
      icon: sportIcon(metadata.icon),
      // Jour en heure locale (toISOString passerait en UTC et décalerait les sorties nocturnes)
      day: [start.getFullYear(), start.getMonth() + 1, start.getDate()]
        .map(part => String(part).padStart(2, '0')).join('-'),
      time: time.format(start),
      elapsed: formatDuration(activity.elapsed_time),
      figures: activity.distance > 0 ? [
        figure('distance', number(activity.distance, 1), 'km'),
        figure('duration', formatDuration(activity.moving_time)),
        usesPace(sport)
          ? figure('avg_pace', formatPace(activity.average_speed), '/km')
          : figure('avg_speed', number(activity.average_speed, 1), 'km/h'),
        figure('elevation', number(activity.total_elevation_gain, 0), 'm')
      ] : [figure('session_duration', formatDuration(activity.elapsed_time))]
    };
  }
}

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}h ${minutes}min` : `${minutes}min`;
}

const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
