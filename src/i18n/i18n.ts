import { DICT } from './dict';

/**
 * Traducciones sin dependencias: la clave es el texto en español (el idioma base de la app)
 * y el diccionario tiene [en, it, fr, de, pt]. Si falta una traducción se muestra el español.
 * Cambiar de idioma recarga la página: así ningún componente necesita suscribirse.
 */
export type Lang = 'es' | 'en' | 'it' | 'fr' | 'de' | 'pt';

export const LANGS: [Lang, string][] = [
  ['es', 'Español'],
  ['en', 'English'],
  ['it', 'Italiano'],
  ['fr', 'Français'],
  ['de', 'Deutsch'],
  ['pt', 'Português'],
];

const LOCALE: Record<Lang, string> = { es: 'es-ES', en: 'en-GB', it: 'it-IT', fr: 'fr-FR', de: 'de-DE', pt: 'pt-PT' };
const INDEX: Record<Exclude<Lang, 'es'>, number> = { en: 0, it: 1, fr: 2, de: 3, pt: 4 };
const KEY = 'tabsy:lang';

function detect(): Lang {
  // Fuera del navegador (tests) siempre español.
  if (typeof window === 'undefined') return 'es';
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && saved in LOCALE) return saved as Lang;
    for (const l of navigator.languages ?? [navigator.language]) {
      const short = l.slice(0, 2).toLowerCase();
      if (short in LOCALE) return short as Lang;
    }
  } catch {
    /* sin localStorage */
  }
  return 'es';
}

let current: Lang = detect();

export const lang = (): Lang => current;
export const locale = (): string => LOCALE[current];

export function setLang(l: Lang) {
  localStorage.setItem(KEY, l);
  location.reload();
}

/** Solo para tests. */
export function setLangForTests(l: Lang) {
  current = l;
}

export function t(key: string, vars?: Record<string, string | number>): string {
  let s = current === 'es' ? key : (DICT[key]?.[INDEX[current]] ?? key);
  if (vars) s = s.replace(/\{(\w+)\}/g, (m: string, k: string) => (k in vars ? String(vars[k]) : m));
  return s;
}
