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

/** El usuario cerró el selector de cuentas de Google (no es un fallo). */
export class NativeSignInCancelled extends Error {
  constructor() {
    super('Inicio de sesión con Google cancelado');
    this.name = 'NativeSignInCancelled';
  }
}

/**
 * Abre el selector nativo de cuentas de Google y devuelve el idToken. No inicia sesión en Firebase
 * (skipNativeAuth): con el token se llama a linkWithCredential / signInWithCredential del SDK web,
 * así el uid anónimo se conserva al vincular.
 */
export async function nativeGoogleIdToken(): Promise<string> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  try {
    const result = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
    const idToken = result.credential?.idToken;
    if (!idToken) throw new Error('Google no devolvió credenciales. Inténtalo de nuevo.');
    return idToken;
  } catch (e) {
    const text = `${(e as { code?: string }).code ?? ''} ${(e as Error).message ?? ''}`.toLowerCase();
    if (text.includes('cancel') || text.includes('12501')) throw new NativeSignInCancelled();
    throw e;
  }
}

/** Limpia la sesión de Google del plugin nativo (si no, el selector recuerda la cuenta anterior). */
export async function nativeGoogleSignOut(): Promise<void> {
  try {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    await FirebaseAuthentication.signOut();
  } catch {
    // Sin sesión nativa que cerrar: no es un error.
  }
}
