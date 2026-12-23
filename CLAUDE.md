# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Strava Dashboard is an Angular 18 application that visualizes Strava activity data through interactive charts and statistics. It features a modern UI with dark/light theme support and displays running, cycling, and hiking/walking statistics across different time periods.

The application integrates with a separate backend API ([strava-dashboard-api](https://github.com/AlexBsrd/strava-dashboard-api)) for session management and OAuth token handling.

## Development Commands

### Setup and Configuration
```bash
npm install                    # Install dependencies
npm run config                 # Generate environment.ts from .env file (required before first run)
```

### Development
```bash
npm start                      # Start dev server (ng serve) on http://localhost:4200
npm run watch                  # Build with watch mode
ng serve                       # Alternative to npm start
```

### Building
```bash
npm run build                  # Build for production (runs config + ng build)
npm run build:prod             # Production build (same as above)
```

### Testing
```bash
npm test                       # Run all tests with Karma
ng test                        # Alternative test command
ng test --include='**/stats.service.spec.ts'  # Run specific test file
```

### Deployment
See [Deployment](#deployment-1): a Docker build on the Raspberry Pi, nothing deploys on push.

## Architecture

### Core Services

**StravaService** ([strava.service.ts](src/app/services/strava.service.ts))
- Redirects to Strava OAuth (`authenticate()`)
- Fetches activities from Strava API v3 with pagination support
- Coordinates with ActivityCacheService for caching
- `loadFullHistory()` downloads activities older than the cache once (Profile page), then keeps them in the cache

**AuthService** ([auth.service.ts](src/app/services/auth.service.ts))
- Exchanges the OAuth code and refreshes the access token through the backend (`/auth/token`, `/auth/refresh`): the Strava client secret never reaches the browser
- `getValidToken()` refreshes silently 5 min before expiry (Strava tokens last 6h); concurrent calls share one refresh
- `logout()` removes only the `strava_*` auth keys: goals, sport config, theme and activity cache survive
- The functional `authInterceptor` adds the token to Strava API calls, retries once after a 401 and logs out if the refresh fails

**ActivityCacheService** ([activity-cache.service.ts](src/app/services/activity-cache.service.ts))
- Caches activities for 15 minutes to reduce API calls
- Implements intelligent refresh logic based on requested period
- Filters activities by period (week, month, current_year, 2024)
- Merges new activities with existing cache for year-based periods

**SessionService** ([session.service.ts](src/app/services/session.service.ts))
- Communicates with the backend API for session management
- Tracks user activity and session lifecycle
- Checks session validity via backend (sessions are created by the backend during the code exchange)

**StatsService** ([stats.service.ts](src/app/services/stats.service.ts))
- Calculates aggregate statistics from activities
- Returns Stats objects with distance, speed, elevation, and time metrics

**ComparisonService** ([comparison.service.ts](src/app/services/comparison.service.ts))
- Calculates deltas between two Stats objects (absolute and percentage)
- Generates smart comparison presets (week vs week, month vs month, etc.)
- Filters activities by custom date ranges
- Formats period labels for display

**ThemeService** ([theme.service.ts](src/app/services/theme.service.ts))
- Manages light/dark theme switching
- Persists theme preference in localStorage
- Supports system preference detection

**GoalService** ([goal.service.ts](src/app/services/goal.service.ts))
- Manages user-defined fitness goals (CRUD operations)
- Calculates real-time progress and projections for goals
- Supports 3 goal types: distance, time, activity count
- Supports 4 time periods: week, month, year, custom
- Stores goals in localStorage for persistence
- Filters activities by sport type when calculating progress
- Provides smart projection based on current pace

### Authentication Flow

1. User initiates login via LoginComponent
2. StravaService redirects to Strava OAuth with required scopes (`read,activity:read_all`)
3. Strava redirects to `/callback` with authorization code
4. AuthCallbackComponent sends the code to the backend (`POST /auth/token`), which exchanges it with Strava and creates the session
5. Tokens stored in localStorage (strava_token, strava_refresh_token, strava_token_expires_at, strava_athlete_id)
6. AuthGuard refreshes the token if needed (`POST /auth/refresh`) and checks the backend session

### Data Flow

1. DashboardComponent requests activities for selected period
2. StravaService checks ActivityCacheService for cached data
3. If cache miss or expired, fetches from Strava API (all pages)
4. Activities filtered by type: Run, Ride, Hike/Walk
5. StatsService calculates statistics per activity type
6. Chart components receive filtered activities and render visualizations

### Key Components

**DashboardComponent** ([dashboard.component.ts](src/app/components/dashboard/dashboard.component.ts))
- One sport at a time: `SportTabsComponent` (last choice kept in localStorage `dashboard_sport`) and `PeriodSelectorComponent` (shared with `/activities` through `PeriodStateService`, current year by default)
- `SportOverviewComponent`: big headline number, key figures, `VolumeChartComponent` (best month or day in orange), latest outings, best paces, story sharing
- Below: highlights, goals, detailed charts of the selected sport
- Orchestrates data loading and error handling

**SportSidebarComponent** ([sport-sidebar](src/app/components/sport-sidebar))
- Settings drawer (displayed sports and groups) opened from the button next to the sport tabs; `SportViewService` holds its open state and the selected sport

**Chart Components**
- ModernActivityChartComponent: Time-series activity visualization
- PaceScatterComponent: Scatter plot for pace analysis
- Both use Chart.js with chartjs-plugin-zoom
- VolumeChartComponent: plain HTML bars, buckets computed in [utils/volume.ts](src/app/utils/volume.ts)

**ShareModalComponent** ([share-modal](src/app/components/share-modal))
- Exports statistics as Instagram-ready story images
- InstagramCardComponent renders stats in shareable format

**ComparisonComponent** ([comparison](src/app/components/comparison))
- Period comparison page allowing users to compare two time periods
- Supports both preset suggestions and custom date ranges
- One sport at a time, with the same `SportTabsComponent` as the dashboard

**Comparison Sub-components**
- ComparisonOverviewComponent: both headline numbers, then each figure with its change
- ComparisonChartComponent: both periods overlaid day by day from their first day ([utils/comparison-curve.ts](src/app/utils/comparison-curve.ts))

**HighlightsComponent** ([highlights](src/app/components/highlights))
- Top of the dashboard: current week vs last week at the same point, closest goal, records of the last 7 days (shown only once the full history is cached), yearly distance milestones and Everest/Earth equivalents
- Pure calculations live in [utils/highlights.ts](src/app/utils/highlights.ts) (also used by the recap)
- The dashboard triggers `loadFullHistory()` once in the background so records are all-time

**RecapComponent** ([recap](src/app/components/recap))
- `/recap`: full-screen "stories" of the year (tap right/left or arrow keys, Escape closes), app chrome hidden
- Last slide shares a 1080×1920 PNG via the native share sheet, or downloads it

**Goal Tracking Components**
- GoalCardComponent: Displays goal progress with animated progress bar, projection, and status
- Shows current vs target, percentage complete, and days remaining
- Color-coded by status: green (completed), blue (on track), orange (behind)
- Smart projection: "À ce rythme : 95 km (95%)"
- Edit/Delete actions built-in
- Supports all goal types (distance, time, count) with proper formatting
- Integrated into DashboardComponent with grid layout

## Configuration

### Environment Variables

Environment configuration is managed via `.env` file and generated into [src/app/environments/environment.ts](src/app/environments/environment.ts) using [generate-env.cjs](generate-env.cjs).

Required variables:
```
STRAVA_CLIENT_ID=           # From Strava API settings
REDIRECT_URI=               # OAuth callback URL (e.g., http://localhost:4200/callback)
API_URL=                    # Backend API URL (e.g., http://localhost:3000/api)
API_KEY=                    # Backend API authentication key
IS_PRODUCTION=              # true/false (only for production builds)
```

**IMPORTANT**: Always run `npm run config` after modifying `.env` to regenerate environment.ts. The environment file is gitignored for security.

### Backend API Dependency

This frontend requires the strava-dashboard-api backend to be running for:
- Session management and validation
- Activity tracking
- OAuth code exchange and token refresh (holds the Strava client secret)

Ensure the backend is running on the URL specified in API_URL before starting development.

## Routing

Routes use lazy loading for all components ([app.routes.ts](src/app/app.routes.ts)):
- `/` - Dashboard (protected by AuthGuard)
- `/compare` - Period comparison (protected by AuthGuard)
- `/activities` - Activities list (protected by AuthGuard)
- `/profile` - User profile (protected by AuthGuard)
- `/recap` - Year recap stories (protected by AuthGuard)
- `/login` - OAuth login page
- `/callback` - OAuth callback handler

## Installable app

[src/manifest.webmanifest](src/manifest.webmanifest) plus the meta tags in `index.html` make the site installable on a phone home screen (icons in `src/assets/icons`). There is no service worker, so there is no offline mode.

## TypeScript Configuration

- Strict mode enabled with all strict checks
- Target: ES2022
- Using Angular standalone components (no NgModules)
- Experimental decorators enabled for Angular

## Deployment

The app runs at https://strava.bsrd.fr on Alex's Raspberry Pi, behind Traefik. A push to master deploys nothing.

On the Pi, `~/dev/strava-dashboard/` holds both repositories plus the shared `docker-compose.yml`, `.env` and README. To deploy: `git pull` in the repository, then `docker compose up -d --build` in the parent folder.

- [Dockerfile](Dockerfile) builds the app; build args end up in the public JavaScript, so never pass a secret
- To preview a branch beside production, build a second container with `BASE_HREF=/apercu/` behind a Traefik path rule that strips the prefix: same origin, so the login and cache are shared
- [nginx.conf](nginx.conf) serves it and proxies `/api` to the backend container, so frontend and API share one origin

The old address, https://alexbsrd.github.io/strava-dashboard/, only serves a redirect page from the `gh-pages` branch: do not deploy the app there. It passes goals and settings to the new site ([legacy-import.ts](src/app/utils/legacy-import.ts)).

## Local preview without a Strava login

Main routes are behind `AuthGuard`. For layout and visual checks without logging in:
1. Back up `src/app/environments/environment.ts` and point `apiUrl` at an unreachable host (`http://127.0.0.1:9/api`): the guard lets a status-0 session check through (it only logs out on 401/404).
2. Serve on a free port (`npx ng serve --port 4300`).
3. On `/login`, seed localStorage: `strava_athlete_id`, `strava_token`, `strava_refresh_token`, `strava_token_expires_at` (seconds, in the future) and `strava_activities_cache` = `{activities, timestamp: now, athleteId, oldestActivityDate, fullLoadAt: now, historyComplete: true}` so no Strava call is made.
4. Restore `environment.ts` afterwards.

For real data, log in to Strava manually in the browser instead.

## Performance

The scroll listener in AppComponent runs outside the Angular zone, and `/activities` precomputes its rows (OnPush, `content-visibility`). Keep date and number formatting out of template methods on long lists: it runs on every change detection.

## Common Patterns

### Adding a New Activity Type
1. Update activity type filter in DashboardComponent
2. Add corresponding stats calculation
3. Create or update chart component to display the data
4. Update period filtering logic if needed

### Adding a New Chart
1. Create component extending Chart.js configuration
2. Import chartjs-plugin-zoom if pan/zoom needed
3. Implement theme-aware colors using CSS variables
4. Handle empty data states gracefully

### Modifying Period Types
1. Update PeriodType in [src/app/types/period.ts](src/app/types/period.ts)
2. Add period logic in ActivityCacheService.getFilteredActivities()
3. Update cache refresh logic in ActivityCacheService.needsRefresh()
4. Add UI option in PeriodSelectorComponent

### Using the Period Comparison Feature
The comparison feature ([/compare](src/app/components/comparison)) allows users to compare statistics between two time periods:

**Preset Comparisons** - Smart suggestions automatically generated:
- Current week vs Previous week
- Current month vs Previous month
- Last 30 days vs Previous 30 days
- Current year vs Previous year

**Custom Comparisons** - User can select any custom date range for both periods

**Comparison Data Displayed**:
- Recent period first, with the older value next to the change
- Percentage change (e.g., +11.2%)
- Color coding: Green for increases, Red for decreases
- Cumulative chart with both periods overlaid

**How it Works**:
1. ComparisonService generates preset suggestions based on current date
2. User selects two periods (preset or custom)
3. ComparisonComponent fetches all activities from Strava
4. Activities filtered by date range for each period
5. Stats calculated for each period using StatsService
6. ComparisonService calculates deltas between the two Stats objects
7. Results displayed for the selected sport

**Adding New Comparison Presets**:
1. Edit ComparisonService.getComparisonPresets()
2. Add new preset with period1 and period2 ComparisonPeriod objects
3. Label will appear in suggestions dropdown automatically
