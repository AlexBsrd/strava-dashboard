/** Un formateur par langue et précision : le créer à chaque nombre ralentit les longues listes */
const numberFormats = new Map<string, Intl.NumberFormat>();

/** Nombre au format de la langue ; une décimale en dessous de 100 par défaut */
export function formatNumber(value: number, lang: string | undefined, digits = value < 100 ? 1 : 0): string {
  const key = `${lang || 'fr'}:${digits}`;
  let format = numberFormats.get(key);
  if (!format) {
    numberFormats.set(key, format = new Intl.NumberFormat(lang || 'fr', {maximumFractionDigits: digits}));
  }
  return format.format(value);
}

/** Durée courte : « 8 h 45 », « 42 min », « 112 h » au-delà de 100 heures */
export function formatHours(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  if (h === 0) return `${minutes} min`;
  return h >= 100 ? `${h} h` : `${h} h ${String(minutes % 60).padStart(2, '0')}`;
}

export const localeOf = (lang: string | undefined): string => lang === 'en' ? 'en-US' : 'fr-FR';
