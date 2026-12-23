import {importLegacySettings} from './legacy-import';

describe('importLegacySettings', () => {
  const hashFor = (settings: unknown) => '#migration=' + encodeURIComponent(JSON.stringify(settings));
  let data: Record<string, string>;
  let storage: Storage;

  beforeEach(() => {
    data = {};
    storage = {
      getItem: (key: string) => data[key] ?? null,
      setItem: (key: string, value: string) => { data[key] = value; }
    } as Storage;
    spyOn(history, 'replaceState');
  });

  it('copie les réglages connus et nettoie l\'adresse', () => {
    importLegacySettings(hashFor({strava_goals: '[{"name":"Été 100 %"}]', theme: 'dark'}), storage);
    expect(data).toEqual({strava_goals: '[{"name":"Été 100 %"}]', theme: 'dark'});
    expect(history.replaceState).toHaveBeenCalled();
  });

  it('ne remplace pas un réglage déjà présent', () => {
    data['theme'] = 'light';
    importLegacySettings(hashFor({theme: 'dark'}), storage);
    expect(data['theme']).toBe('light');
  });

  it('ignore les autres clés, dont les tokens', () => {
    importLegacySettings(hashFor({strava_token: 'x', strava_athlete_id: '1', theme: 3}), storage);
    expect(data).toEqual({});
  });

  it('ignore un contenu illisible', () => {
    spyOn(console, 'warn');
    importLegacySettings('#migration=%7Bcassé', storage);
    expect(data).toEqual({});
  });

  it('ne fait rien sans fragment de migration', () => {
    importLegacySettings('#autre', storage);
    expect(history.replaceState).not.toHaveBeenCalled();
  });
});
