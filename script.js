// Page de l'ancienne adresse, copiée en index.html ET 404.html sur la branche gh-pages.
// Volontairement sans redirection automatique : le visiteur doit savoir qu'il devra se reconnecter.
(function () {
  var NOUVEAU_SITE = 'https://strava.bsrd.fr/';
  var PAGES = ['activities', 'profile', 'compare', 'recap'];
  // Jamais les tokens Strava (voir src/app/utils/legacy-import.ts dans le dépôt)
  var REGLAGES = ['strava_goals', 'sport_config', 'dashboard_display_preferences', 'strava_language', 'theme'];
  var ANGLAIS = {
    titre: 'Strava Dashboard has moved',
    intro: 'Your statistics are now at strava.bsrd.fr. This old page no longer shows them.',
    premiere: 'On your first visit',
    connexionTitre: 'Sign in with Strava again',
    connexion: 'You need to do this once to get your activities back. They then load on their own.',
    reglagesTitre: 'Keep your goals and settings',
    reglages: 'Use the button below from this browser: it takes them with you.',
    favoriTitre: 'Replace your bookmark',
    favori: 'Same for the icon on your phone\'s home screen, if you had one.',
    bouton: 'Go to strava.bsrd.fr'
  };

  function lire(cle) {
    try { return localStorage.getItem(cle); } catch (e) { return null; }
  }

  var sombre = matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', lire('theme') || (sombre ? 'dark' : 'light'));

  // Même règle que l'application : langue choisie, sinon celle du navigateur, sinon français
  var langue = lire('strava_language') || (navigator.language || 'fr').split('-')[0].toLowerCase();
  if (langue === 'en') {
    document.documentElement.lang = 'en';
    document.title = ANGLAIS.titre;
    document.querySelectorAll('[data-t]').forEach(function (el) {
      el.textContent = ANGLAIS[el.getAttribute('data-t')];
    });
  }

  var page = location.pathname.replace(/^\/strava-dashboard\/?/, '').replace(/\/$/, '');
  var url = NOUVEAU_SITE + (PAGES.indexOf(page) >= 0 ? page : '');
  var reglages = {};
  REGLAGES.forEach(function (cle) {
    var valeur = lire(cle);
    if (valeur !== null) reglages[cle] = valeur;
  });
  if (Object.keys(reglages).length) {
    url += '#migration=' + encodeURIComponent(JSON.stringify(reglages));
  }
  document.getElementById('reglages').hidden = !(reglages.strava_goals || reglages.sport_config || reglages.dashboard_display_preferences);
  document.getElementById('lien').href = url;
})();
