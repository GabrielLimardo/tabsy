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

/** Igual que nativeShareFile pero con un archivo binario (comprobante en PDF, por ejemplo). */
export async function nativeShareBase64(fileName: string, base64: string, title: string): Promise<boolean> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { uri } = await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache });
  return nativeShare({ title, files: [uri] });
}
