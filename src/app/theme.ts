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
