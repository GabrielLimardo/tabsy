import { Capacitor } from '@capacitor/core';

/**
 * Diferencias entre la web y el APK de Android (Capacitor). El código de la app es el mismo;
 * acá van solo las cosas que el WebView de Android no trae (compartir, descargar archivos).
 */

/** true dentro del APK; false en el navegador o la PWA. */
export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

/** Hoja de compartir nativa de Android. Devuelve false si se canceló o falló. */
export async function nativeShare(opts: { title?: string; text?: string; url?: string; files?: string[] }): Promise<boolean> {
  const { Share } = await import('@capacitor/share');
  try {
    await Share.share({ ...opts, dialogTitle: opts.title });
    return true;
  } catch {
    return false;
  }
}

/** Guarda un archivo de texto en la caché de la app y abre "Compartir" para mandarlo o guardarlo. */
export async function nativeShareFile(fileName: string, content: string, title: string): Promise<boolean> {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
  const { uri } = await Filesystem.writeFile({ path: fileName, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
  return nativeShare({ title, files: [uri] });
}

/** Links que abren la app desde afuera (cuando haya dominio propio con App Links): llevan a la ruta del hash. */
export function listenDeepLinks() {
  if (!isNative()) return;
  const open = (url?: string) => {
    const i = url?.indexOf('#/') ?? -1;
    if (url && i >= 0) location.hash = url.slice(i);
  };
  void import('@capacitor/app').then(({ App }) => {
    App.addListener('appUrlOpen', ({ url }) => open(url));
    // Abierta en frío desde un acceso directo (mantener apretado el ícono → "Nuevo gasto").
    void App.getLaunchUrl().then((r) => open(r?.url));
  });
}

/**
 * Cierra lo que esté abierto encima de la pantalla (visor, hoja, menú, selector desplegado).
 * Devuelve true si cerró algo. Lo usan el botón Atrás de Android y la tecla Escape.
 */
export function closeTopOverlay(): boolean {
  if (typeof document === 'undefined') return false;
  for (const sel of ['.viewer-close', '.sheet-backdrop', '.backdrop']) {
    const els = document.querySelectorAll<HTMLElement>(sel);
    const top = els[els.length - 1];
    if (top) {
      top.click();
      return true;
    }
  }
  const details = document.querySelectorAll<HTMLDetailsElement>('details[open]');
  const last = details[details.length - 1];
  if (last) {
    last.open = false;
    return true;
  }
  return false;
}

/**
 * Botón Atrás de Android: primero cierra menús y hojas; si no hay nada abierto, vuelve a la
 * pantalla anterior, y en la primera pantalla minimiza la app (no la cierra: así no pierde el estado).
 * En la web, Escape hace lo mismo con menús y hojas.
 */
/**
 * En el APK no hay service worker. Si quedó uno de la 1.3.0 y esta versión llegó a cargarse, se quita
 * (con sus cachés) para que la próxima apertura use los archivos del APK. Los datos no se tocan.
 */
export function removeStaleServiceWorker() {
  if (!isNative() || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.getRegistrations().then(async (regs) => {
    if (regs.length === 0) return;
    await Promise.all(regs.map((r) => r.unregister()));
    if ('caches' in window) for (const key of await caches.keys()) await caches.delete(key);
  });
}

export function listenBackButton() {
  if (typeof window === 'undefined') return;
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && closeTopOverlay()) e.preventDefault();
  });
  if (!isNative()) return;
  void import('@capacitor/app').then(({ App }) => {
    void App.addListener('backButton', ({ canGoBack }) => {
      if (closeTopOverlay()) return;
      if (canGoBack) history.back();
      else void App.minimizeApp();
    });
  });
}

/** Igual que nativeShareFile pero con un archivo binario (comprobante en PDF, por ejemplo). */
export async function nativeShareBase64(fileName: string, base64: string, title: string): Promise<boolean> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { uri } = await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache });
  return nativeShare({ title, files: [uri] });
}
