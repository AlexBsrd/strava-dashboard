import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, takeUntil } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ComparisonPeriod, ComparisonPreset, StatsComparison } from '../../types/comparison';
import { ComparisonService } from '../../services/comparison.service';
import { StravaService } from '../../services/strava.service';
import { AuthService } from '../../services/auth.service';
import { StatsService } from '../../services/stats.service';
import { Activity } from '../../models/activity';
import { ComparisonOverviewComponent } from '../comparison-overview/comparison-overview.component';
import { ComparisonChartComponent } from '../comparison-chart/comparison-chart.component';
import { SpinnerComponent } from '../spinner/spinner.component';
import { IconComponent } from '../icon/icon.component';
import { SportTabsComponent } from '../sport-tabs/sport-tabs.component';
import { SportConfigService } from '../../services/sport-config.service';
import { SportViewService } from '../../services/sport-view.service';
import { SportGroup, getSportMetadata, getRecommendedMetrics } from '../../types/sport-config';

/** Interface pour les comparaisons groupées par sport */
interface GroupComparisonData {
  group: SportGroup;
  activities1: Activity[];
  activities2: Activity[];
  comparison: StatsComparison;
}

@Component({
  selector: 'app-comparison',
  standalone: true,
  imports: [
    FormsModule,
    TranslateModule,
    ComparisonOverviewComponent,
    ComparisonChartComponent,
    SpinnerComponent,
    IconComponent,
    SportTabsComponent
  ],
  templateUrl: './comparison.component.html',
  styleUrls: ['./comparison.component.css']
})
export class ComparisonComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  period1: ComparisonPeriod | null = null;
  period2: ComparisonPeriod | null = null;

  isLoading = false;
  error: string | null = null;
  authError = false;
  hasCompared = false;

  // Activities per period
  activities1: Activity[] = [];
  activities2: Activity[] = [];

  // Comparaisons groupées dynamiques
  groupComparisons: GroupComparisonData[] = [];
  /** Sports pratiqués pendant l'une des deux périodes, et celui qui est affiché */
  sportGroups: SportGroup[] = [];
  selected: GroupComparisonData | null = null;

  // Sélecteur inline (sur la page)
  presets: ComparisonPreset[] = [];
  showCustom = false;
  customStart1 = '';
  customEnd1 = '';
  customStart2 = '';
  customEnd2 = '';

  constructor(
    private comparisonService: ComparisonService,
    private stravaService: StravaService,
    private authService: AuthService,
    private statsService: StatsService,
    private sportConfigService: SportConfigService,
    private sportView: SportViewService,
    private translateService: TranslateService
  ) {}

  ngOnInit() {
    // Charger les préréglages pour le sélecteur inline
    this.presets = this.comparisonService.getComparisonPresets();

    // S'abonner aux changements de configuration des sports (config complète pour détecter les changements de types)
    this.sportConfigService.config$
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        // Re-calculer les comparaisons quand la config change
        if (this.hasCompared) {
          this.filterAndCalculateComparisons();
        }
      });
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onCompare() {
    if (!this.period1 || !this.period2) {
      return;
    }

    if (!this.checkAuth()) {
      return;
    }

    this.loadComparisonData();
  }

  /** Sélectionne un préréglage et lance directement la comparaison */
  selectPreset(preset: ComparisonPreset) {
    this.period1 = preset.period1;
    this.period2 = preset.period2;
    this.onCompare();
  }

  /** Affiche un autre sport et s'en souvient pour la prochaine visite */
  selectSport(groupId: string) {
    this.selected = this.groupComparisons.find(data => data.group.id === groupId) ?? null;
    this.sportView.selectedSport = groupId;
  }

  /** Vrai si les 4 dates personnalisées sont renseignées */
  canRunCustom(): boolean {
    return !!(this.customStart1 && this.customEnd1 && this.customStart2 && this.customEnd2)
      && this.customStart1 <= this.customEnd1 && this.customStart2 <= this.customEnd2;
  }

  /** Construit deux périodes personnalisées et lance la comparaison */
  applyCustom() {
    if (!this.canRunCustom()) {
      return;
    }
    const period = (start: string, end: string, labelKey: string): ComparisonPeriod => ({
      type: 'custom',
      label: this.translateService.instant(labelKey),
      // Heure locale : une date seule serait lue en UTC
      startDate: new Date(`${start}T00:00`),
      endDate: new Date(`${end}T23:59:59.999`)
    });
    this.period1 = period(this.customStart1, this.customEnd1, 'comparison.period_selector.period_1');
    this.period2 = period(this.customStart2, this.customEnd2, 'comparison.period_selector.period_2');
    this.onCompare();
  }

  /** Revient au sélecteur depuis l'écran de résultats */
  changeComparison() {
    this.hasCompared = false;
  }

  periodName(period: ComparisonPeriod): string {
    return this.comparisonService.periodName(period);
  }

  private loadComparisonData() {
    this.isLoading = true;
    this.error = null;
    this.authError = false;
    this.hasCompared = false;

    if (!this.period1 || !this.period2) {
      this.isLoading = false;
      return;
    }

    // Fetch all recent activities (2 years) to ensure we have data for all possible comparisons
    this.stravaService.loadAllRecentActivities().subscribe({
      next: (allActivities) => {
        if (!this.period1 || !this.period2) return;

        // Filter activities by each period
        this.activities1 = this.comparisonService.filterActivitiesByPeriod(allActivities, this.period1);
        this.activities2 = this.comparisonService.filterActivitiesByPeriod(allActivities, this.period2);

        // Filter by activity type and calculate comparisons
        this.filterAndCalculateComparisons();

        this.isLoading = false;
        this.hasCompared = true;
      },
      error: (error) => {
        console.error('Error loading activities:', error);
        this.handleError(error);
      }
    });
  }

  private handleError(error: any) {
    this.isLoading = false;

    if (error.status === 401) {
      this.handleAuthError();
    } else {
      this.error = this.translateService.instant('errors.loading_error.title');
      this.authError = false;
    }
  }

  /**
   * Filtre les activités par groupe et calcule les comparaisons
   */
  private filterAndCalculateComparisons() {
    const enabledGroups = this.sportConfigService.getEnabledGroups();

    this.groupComparisons = enabledGroups.map(group => {
      const activities1 = this.sportConfigService.filterActivitiesByGroup(this.activities1, group);
      const activities2 = this.sportConfigService.filterActivitiesByGroup(this.activities2, group);

      const stats1 = this.statsService.calculateStats(activities1);
      const stats2 = this.statsService.calculateStats(activities2);
      const comparison = this.comparisonService.compareStats(stats1, stats2);

      return {
        group,
        activities1,
        activities2,
        comparison
      };
    });

    // Ajouter les sports individuels activés (même s'ils sont dans un groupe)
    const config = this.sportConfigService.getConfig();

    for (const type of config.ungroupedSportsEnabled) {
      const metadata = getSportMetadata(type);

      // Filtrer les activités par type
      const typeActivities1 = this.activities1.filter(a => (a.sport_type || a.type) === type);
      const typeActivities2 = this.activities2.filter(a => (a.sport_type || a.type) === type);

      // Ne pas ajouter si aucune activité dans les deux périodes
      if (typeActivities1.length === 0 && typeActivities2.length === 0) {
        continue;
      }

      // Récupérer la configuration des métriques pour ce sport
      const sportConfig = this.sportConfigService.getUngroupedSportConfig(type);
      const visibleMetrics = sportConfig?.visibleMetrics || getRecommendedMetrics([type]);

      // Créer un groupe virtuel pour ce sport individuel
      const virtualGroup: SportGroup = {
        id: `individual-${type}`,
        nameKey: metadata.labelKey,
        types: [type],
        icon: metadata.icon,
        color: this.getColorForCategory(metadata.category),
        isDefault: false,
        isEnabled: true,
        order: 999,
        visibleMetrics: visibleMetrics
      };

      const stats1 = this.statsService.calculateStats(typeActivities1);
      const stats2 = this.statsService.calculateStats(typeActivities2);
      const comparison = this.comparisonService.compareStats(stats1, stats2);

      this.groupComparisons.push({
        group: virtualGroup,
        activities1: typeActivities1,
        activities2: typeActivities2,
        comparison
      });
    }

    this.groupComparisons = this.groupComparisons
      .filter(data => data.activities1.length > 0 || data.activities2.length > 0);
    this.sportGroups = this.groupComparisons.map(data => data.group);
    const wanted = this.selected?.group.id ?? this.sportView.selectedSport;
    this.selected = this.groupComparisons.find(data => data.group.id === wanted) ?? this.groupComparisons[0] ?? null;
  }

  /** Retourne une couleur par défaut selon la catégorie de sport */
  private getColorForCategory(category: string): string {
    const colors: Record<string, string> = {
      'running': '#ef4444',
      'cycling': '#3b82f6',
      'walking': '#22c55e',
      'fitness': '#8b5cf6',
      'water': '#06b6d4',
      'winter': '#64748b',
      'other': '#f97316'
    };
    return colors[category] || '#6b7280';
  }

  private checkAuth(): boolean {
    if (!this.authService.hasSession()) {
      this.handleAuthError();
      return false;
    }
    return true;
  }

  private handleAuthError() {
    this.authError = true;
    this.error = null;
    this.isLoading = false;
  }

  reconnectToStrava() {
    this.stravaService.authenticate();
  }
}
