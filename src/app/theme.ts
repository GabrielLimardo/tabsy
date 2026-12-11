import { isNative } from './native';

/** Tema de la app: automático (sigue al teléfono), oscuro o claro. Se guarda en el dispositivo. */
export type Theme = 'auto' | 'dark' | 'light';
const KEY = 'tabsy:theme';

export function getTheme(): Theme {
  const v = localStorage.getItem(KEY);
  return v === 'dark' || v === 'light' ? v : 'auto';
}

function resolved(theme: Theme): 'dark' | 'light' {
  if (theme !== 'auto') return theme;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** Aplica el tema al documento (y al color de la barra del navegador / PWA). */
export function applyTheme(theme = getTheme()) {
  const r = resolved(theme);
  document.documentElement.dataset.theme = r;
  const bg = r === 'light' ? '#f5f6fa' : '#0b0d12';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  // En el APK, la barra de arriba (hora, batería) acompaña al tema: fondo del mismo color y texto que se lea.
  if (isNative())
    void import('@capacitor/status-bar')
      .then(({ StatusBar, Style }) => Promise.all([StatusBar.setStyle({ style: r === 'light' ? Style.Light : Style.Dark }), StatusBar.setBackgroundColor({ color: bg })]))
      .catch(() => {});
}

export function setTheme(theme: Theme) {
  if (theme === 'auto') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme);
  applyTheme(theme);
}

/** En automático, si el teléfono cambia de claro a oscuro, la app lo sigue. */
export function watchSystemTheme() {
  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => {
    if (getTheme() === 'auto') applyTheme('auto');
  });
}

// ── Color de acento (Tabsy+) ────────────────────────────────────────────

export const ACCENTS = {
  blue: ['#5b8cff', '#3d6cf0'],
  green: ['#22b07d', '#15935f'],
  purple: ['#9b6bff', '#7f4ff0'],
  coral: ['#ff6b5b', '#ec4f3e'],
  amber: ['#f0a020', '#d4880c'],
  pink: ['#ec5fa8', '#d6408f'],
} as const;
export type Accent = keyof typeof ACCENTS;
const ACCENT_KEY = 'tabsy:accent';

export function getAccent(): Accent {
  const v = localStorage.getItem(ACCENT_KEY);
  return v && v in ACCENTS ? (v as Accent) : 'blue';
}

/** Pinta el acento elegido; sin Tabsy+ siempre el azul de siempre (la elección queda guardada). */
export function applyAccent(plus: boolean, accent = getAccent()) {
  const a = plus ? accent : 'blue';
  const s = document.documentElement.style;
  if (a === 'blue') {
    s.removeProperty('--accent');
    s.removeProperty('--accent-2');
  } else {
    s.setProperty('--accent', ACCENTS[a][0]);
    s.setProperty('--accent-2', ACCENTS[a][1]);
  }
}

export function setAccent(accent: Accent) {
  localStorage.setItem(ACCENT_KEY, accent);
  applyAccent(true, accent);
}
