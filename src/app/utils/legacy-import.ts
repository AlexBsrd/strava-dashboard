/**
 * Reprise des objectifs et réglages de l'ancien site (alexbsrd.github.io).
 * Sa page de redirection les transmet dans l'adresse : #migration=<JSON encodé>.
 * Le fragment (#…) n'est jamais envoyé au serveur. Les tokens Strava n'en font pas partie.
 */
const PREFIX = '#migration=';
const IMPORTABLE_KEYS = [
  'strava_goals',
  'sport_config',
  'dashboard_display_preferences',
  'strava_language',
  'theme'
];

/** Copie les réglages reçus sans jamais remplacer ceux déjà présents, puis nettoie l'adresse. */
export function importLegacySettings(
  hash: string = window.location.hash,
  storage: Storage = localStorage
): void {
  if (!hash.startsWith(PREFIX)) {
    return;
  }

  try {
    const settings = JSON.parse(decodeURIComponent(hash.slice(PREFIX.length)));
    for (const key of IMPORTABLE_KEYS) {
      const value = settings?.[key];
      if (typeof value === 'string' && storage.getItem(key) === null) {
        storage.setItem(key, value);
      }
    }
  } catch (error) {
    console.warn('Réglages de l\'ancien site illisibles, ignorés :', error);
  }

  history.replaceState(history.state, '', window.location.pathname + window.location.search);
}
