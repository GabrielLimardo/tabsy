import { useEffect, useState } from 'react';
import { isNative } from './native';

/**
 * "Instalar app" en Android/Chrome/Edge: el navegador avisa con `beforeinstallprompt`
 * (solo en HTTPS o localhost). Lo guardamos para mostrar nuestro propio botón.
 */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

/** Instalada = PWA abierta como app, o directamente el APK de Android (Capacitor). */
export const isInstalled = () =>
  isNative() ||
  (typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true));
/** iPhone/iPad (los iPad nuevos dicen "Macintosh" pero tienen pantalla táctil). Safari no tiene `beforeinstallprompt`. */
export const isIOS = () =>
  typeof navigator !== 'undefined' && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
export const isAndroid = () => typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

export function useInstall() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return {
    available: !!deferred,
    installed: isInstalled(),
    /** En iPhone no hay botón de instalar: se muestran los pasos (Compartir → Añadir a pantalla de inicio). */
    iosManual: isIOS() && !isInstalled(),
    install: async () => {
      if (!deferred) return false;
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      deferred = null;
      notify();
      return outcome === 'accepted';
    },
  };
}
