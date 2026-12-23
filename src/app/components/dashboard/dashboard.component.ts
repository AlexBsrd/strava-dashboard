// src/app/components/dashboard/dashboard.component.ts
import {Component, OnDestroy, OnInit} from '@angular/core';
import {CommonModule} from '@angular/common';
import {Router} from '@angular/router';
import {Subject, skip, takeUntil, distinctUntilChanged} from 'rxjs';
import {TranslateModule, TranslateService} from '@ngx-translate/core';
import {StravaService} from '../../services/strava.service';
import {AuthService} from '../../services/auth.service';
import {StatsService} from '../../services/stats.service';
import {Stats} from "../../models/stats";
import {SpinnerComponent} from "../spinner/spinner.component";
import {ModernActivityChartComponent} from "../modern-activity-chart/modern-activity-chart.component";
import {Activity} from "../../models/activity";
import {PaceScatterComponent} from "../pace-scatter/pace-scatter.component";
import {PeriodType} from "../../types/period";
import {ActivityCacheService} from "../../services/activity-cache.service";
import {SportConfigService} from "../../services/sport-config.service";
import {PeriodStateService} from "../../services/period-state.service";
import {SportGroup, StravaActivityType, getSportMetadata, getRecommendedMetrics, ALL_METRICS} from "../../types/sport-config";
import {GoalService} from "../../services/goal.service";
import {Goal, GoalProgress} from "../../models/goal";
import {GoalCardComponent} from "../goal-card/goal-card.component";
import {GoalFormComponent} from "../goal-form/goal-form.component";
import {DisplayPreferencesService, DisplayPreferences} from "../../services/display-preferences.service";
import {IconComponent} from "../icon/icon.component";
import {HighlightsComponent} from "../highlights/highlights.component";
import {PeriodSelectorComponent} from "../period-selector/period-selector.component";
import {SportTabsComponent} from "../sport-tabs/sport-tabs.component";
import {SportViewService} from "../../services/sport-view.service";
import {SportOverviewComponent} from "../sport-overview/sport-overview.component";

/** Interface pour les données groupées par sport */
interface GroupedStatsData {
  group: SportGroup;
  activities: Activity[];
  stats: Stats;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    TranslateModule,
    SpinnerComponent,
    ModernActivityChartComponent,
    PaceScatterComponent,
    GoalCardComponent,
    GoalFormComponent,
    HighlightsComponent,
    PeriodSelectorComponent,
    SportTabsComponent,
    SportOverviewComponent,
    IconComponent
  ],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  selectedPeriod: PeriodType;

  isLoading = false;
  isInitialLoad = true;
  /** Synchronisation Strava en cours (arrière-plan ou manuelle), le contenu reste affiché */
  isSyncing = false;
  error: string | null = null;
  authError = false;

  // Données groupées dynamiques
  groupedStatsData: GroupedStatsData[] = [];
  /** Sports proposés en onglets, et celui qui est affiché */
  sportGroups: SportGroup[] = [];
  selected: GroupedStatsData | null = null;

  allActivities: Activity[] = [];

  // Données pour les goals
  goalProgresses: GoalProgress[] = [];
  showGoalForm: boolean = false;
  editingGoal: Goal | null = null;
  availableSports: string[] = [];

  // Display preferences
  displayPreferences: DisplayPreferences = { showGoals: true };

  constructor(
    private stravaService: StravaService,
    private authService: AuthService,
    private statsService: StatsService,
    private router: Router,
    private activityCache: ActivityCacheService,
    private sportConfigService: SportConfigService,
    private periodStateService: PeriodStateService,
    private goalService: GoalService,
    private displayPreferencesService: DisplayPreferencesService,
    private translateService: TranslateService,
    private sportView: SportViewService
  ) {
    this.selectedPeriod = this.periodStateService.getDashboardPeriod();
  }

  ngOnInit() {
    if (!this.checkAuth()) {
      return;
    }

    // S'abonner aux préférences d'affichage
    this.displayPreferencesService.getPreferences()
      .pipe(takeUntil(this.destroy$))
      .subscribe(prefs => {
        this.displayPreferences = prefs;
      });

    // S'abonner aux changements de configuration des sports (config complète pour détecter les changements de types)
    // (skip : la configuration initiale est lue par le premier affichage)
    this.sportConfigService.config$
      .pipe(skip(1), takeUntil(this.destroy$))
      .subscribe(() => {
        // Re-filtrer les activités quand la config change
        if (this.activityCache.getAllActivities().length > 0) {
          this.updateActivitiesDisplay(this.allActivities);
        }
      });

    // S'abonner aux changements de période depuis le sélecteur
    this.periodStateService.dashboardPeriod$
      .pipe(
        takeUntil(this.destroy$),
        distinctUntilChanged()
      )
      .subscribe(period => {
        if (period !== this.selectedPeriod) {
          this.selectedPeriod = period;

          if (this.isSyncing) {
            // Synchro en cours : affichage immédiat depuis le cache, la fin de synchro
            // rafraîchira la période sélectionnée
            this.updateActivitiesDisplay(this.activityCache.getFilteredActivities(period));
          } else if (this.activityCache.getAllActivities().length > 0) {
            // Pas allActivities : il est vide si la période précédente n'avait aucune activité
            this.loadData();
          }
        }
      });

    this.loadInitialData();
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Affiche un autre sport et s'en souvient pour la prochaine visite */
  selectSport(groupId: string): void {
    this.selected = this.groupedStatsData.find(data => data.group.id === groupId) ?? null;
    this.sportView.selectedSport = groupId;
  }

  /** Famille de sport attendue par les graphiques détaillés, null s'ils n'ont rien à montrer pour ce sport */
  get chartSport(): string | null {
    const categories = new Set(this.selected?.group.types.map(type => getSportMetadata(type).category));
    if (categories.has('running')) return 'Run';
    if (categories.has('cycling')) return 'Ride';
    return categories.has('walking') ? 'Walk/Hike' : null;
  }

  reconnectToStrava() {
    this.stravaService.authenticate();
  }

  protected loadInitialData(forceFullReload = false) {
    this.error = null;
    this.authError = false;

    // Cache local disponible : affichage immédiat, synchronisation en arrière-plan
    const hasCache = this.activityCache.getAllActivities().length > 0;
    if (hasCache) {
      this.updateActivitiesDisplay(this.activityCache.getFilteredActivities(this.selectedPeriod));
      this.isLoading = false;
      this.isInitialLoad = false;
      if (!forceFullReload && !this.activityCache.needsRefresh(this.selectedPeriod)) {
        this.ensureFullHistory();
        return;
      }
    } else {
      this.isLoading = true;
      this.isInitialLoad = true;
    }

    // Charge les 2 dernières années, ou seulement les activités récentes si le cache est complet
    this.isSyncing = true;
    this.stravaService.loadAllRecentActivities(forceFullReload).subscribe({
      next: () => {
        const filteredActivities = this.activityCache.getFilteredActivities(this.selectedPeriod);
        this.updateActivitiesDisplay(filteredActivities);
        this.isLoading = false;
        this.isInitialLoad = false;
        this.isSyncing = false;
        this.ensureFullHistory();
      },
      error: (error) => {
        console.error('Error loading activities:', error);
        this.isLoading = false;
        this.isInitialLoad = false;
        this.isSyncing = false;

        if (error.status === 401) {
          this.handleAuthError();
        } else if (!hasCache) {
          // Avec un cache, on garde les données affichées plutôt qu'une erreur
          this.error = this.translateService.instant('errors.loading_error.title');
          this.authError = false;
        }
      }
    });
  }

  /** Rafraîchissement manuel : recharge complètement les 2 dernières années depuis Strava */
  refreshActivities() {
    this.loadInitialData(true);
  }

  /** Les records « de tous les temps » ont besoin de l'historique complet, téléchargé une seule fois */
  private ensureFullHistory() {
    if (!this.activityCache.isHistoryComplete()) {
      this.stravaService.loadFullHistory().subscribe({
        error: error => console.warn('Full history load failed:', error)
      });
    }
  }

  get lastSync(): Date | null {
    return this.activityCache.getLastUpdate();
  }

  /** Jour de la dernière synchro, ex. « 23 déc. » */
  get lastSyncDay(): string {
    const locale = this.translateService.currentLang === 'en' ? 'en-US' : 'fr-FR';
    return this.lastSync?.toLocaleDateString(locale, { day: 'numeric', month: 'short' }) ?? '';
  }

  protected loadData() {
    this.isLoading = true;
    this.error = null;
    this.authError = false;

    // Charger les activités via le service (utilise le cache si disponible)
    this.stravaService.getActivities(this.selectedPeriod).subscribe({
      next: (activities) => {
        this.updateActivitiesDisplay(activities);
        this.isLoading = false;
      },
      error: (error) => {
        console.error('Error loading activities:', error);
        this.isLoading = false;

        if (error.status === 401) {
          this.handleAuthError();
        } else {
          this.error = this.translateService.instant('errors.loading_error.title');
          this.authError = false;
        }
      }
    });
  }

  private updateActivitiesDisplay(activities: Activity[]) {
    this.allActivities = activities;

    // Calculer la progression des goals
    this.updateGoalProgresses(activities);

    // Détecter les types d'activités disponibles
    this.sportConfigService.detectAvailableTypes(activities);

    // Filtrer les activités par groupes activés
    const enabledGroups = this.sportConfigService.getEnabledGroups();
    this.groupedStatsData = enabledGroups.map(group => {
      const groupActivities = this.sportConfigService.filterActivitiesByGroup(activities, group);
      return {
        group,
        activities: groupActivities,
        stats: this.statsService.calculateStats(groupActivities)
      };
    });

    // Ajouter les sports individuels activés (même s'ils sont dans un groupe)
    const config = this.sportConfigService.getConfig();

    for (const type of config.ungroupedSportsEnabled) {
      const metadata = getSportMetadata(type);
      // Utiliser sport_type pour le filtrage (ex: TrailRun)
      const typeActivities = activities.filter(a => (a.sport_type || a.type) === type);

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
        order: 999, // À la fin
        visibleMetrics: visibleMetrics
      };

      this.groupedStatsData.push({
        group: virtualGroup,
        activities: typeActivities,
        stats: this.statsService.calculateStats(typeActivities)
      });
    }

    this.updateSportTabs();
  }

  /** Un onglet par sport déjà pratiqué, même sans sortie sur la période : les onglets ne bougent pas quand on en change */
  private updateSportTabs(): void {
    const allActivities = this.activityCache.getAllActivities();
    const practised = this.groupedStatsData.filter(({group}) =>
      this.sportConfigService.filterActivitiesByGroup(allActivities, group).length > 0);
    this.sportGroups = practised.map(data => data.group);

    const wanted = this.selected?.group.id ?? this.sportView.selectedSport;
    this.selected = practised.find(data => data.group.id === wanted)
      ?? practised.find(data => data.activities.length > 0)
      ?? practised[0] ?? null;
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

  /** Update goal progresses based on ALL cached activities (not filtered by dashboard period) */
  private updateGoalProgresses(activities: Activity[]): void {
    const activeGoals = this.goalService.getActiveGoals();
    // Get ALL activities from cache, not just the filtered ones for the current period
    const allCachedActivities = this.activityCache.getAllActivities();
    this.goalProgresses = activeGoals.map(goal =>
      this.goalService.calculateProgress(goal, allCachedActivities)
    );
  }

  /** Open form to create a new goal */
  openCreateGoalForm(): void {
    this.editingGoal = null;
    this.updateAvailableSports();
    this.showGoalForm = true;
  }

  /** Open form to edit an existing goal */
  onEditGoal(goalId: string): void {
    const goal = this.goalService.getGoalById(goalId);
    if (goal) {
      this.editingGoal = goal;
      this.updateAvailableSports();
      this.showGoalForm = true;
    }
  }

  /** Handle goal form save */
  onSaveGoal(goalData: Partial<Goal>): void {
    if (this.editingGoal) {
      // Update existing goal
      this.goalService.updateGoal(this.editingGoal.id, goalData);
    } else {
      // Create new goal - ensure all required fields are present
      if (goalData.name && goalData.type && goalData.target && goalData.period) {
        this.goalService.createGoal({
          name: goalData.name,
          type: goalData.type,
          target: goalData.target,
          period: goalData.period,
          sportTypes: goalData.sportTypes,
          startDate: goalData.startDate,
          endDate: goalData.endDate
        });
      }
    }
    this.showGoalForm = false;
    this.editingGoal = null;
    this.updateGoalProgresses(this.activityCache.getAllActivities());
  }

  /** Handle goal form cancel */
  onCancelGoalForm(): void {
    this.showGoalForm = false;
    this.editingGoal = null;
  }

  /** Handle goal delete */
  onDeleteGoal(goalId: string): void {
    this.goalService.deleteGoal(goalId);
    this.updateGoalProgresses(this.activityCache.getAllActivities());
  }

  /** Update available sports list from activities */
  private updateAvailableSports(): void {
    const allActivities = this.activityCache.getAllActivities();
    const sportsSet = new Set<string>();
    allActivities.forEach(activity => {
      sportsSet.add(activity.sport_type || activity.type);
    });
    this.availableSports = Array.from(sportsSet).sort();
  }

  /** Get limited goal progresses (max 4) */
  get limitedGoalProgresses(): GoalProgress[] {
    return this.goalProgresses.slice(0, 4);
  }
}
