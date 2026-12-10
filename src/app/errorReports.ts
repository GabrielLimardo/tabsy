import { useEffect, useState } from 'react';
import type { Repo } from '../data/repo';
import { isNative } from './native';

/**
 * Informes de fallos, gratis y solo si la persona los activa (Perfil). Apagados por defecto.
 *
 * - Cuando la app falla por un error sin atender (window.onerror / promesa rechazada), manda UN documento
 *   a Firestore (errorReports/, solo escritura: nadie puede leerlo desde la app; se mira en la consola de Firebase).
 * - Qué se manda: tipo, mensaje y pila ya limpiados (sin URLs, sin ids, sin contenido), versión de la app,
 *   plataforma (android/web) y hora. Nunca nombres, títulos, importes, ids de grupos ni de cuenta.
 * - Tope de 5 informes por sesión y sin repetidos. Solo en modo nube (en local no hay servidor).
 * - Los cierres nativos del APK (fuera del WebView) los cubre Android vitals de Play Console, sin código nuestro.
 */
const KEY = 'tabsy:errorReports';
const MAX_PER_SESSION = 5;

export interface ErrorReport {
  at: number;
  kind: 'error' | 'rejection';
  message: string;
  stack: string;
  version: string;
  platform: 'android' | 'web';
}

/** Saca de un texto lo que podría identificar algo: URLs, rutas del hash (#/g/<id>), tokens largos y correos. */
export function scrub(text: string, max: number): string {
  return text
    .replace(/https?:\/\/[^\s)'"]+/g, (u) => {
      const m = u.match(/\/([^/?#\s)]+\.(?:js|mjs|ts|tsx)):(\d+):(\d+)/) ?? u.match(/\/([^/?#\s)]+\.(?:js|mjs|ts|tsx))/);
      return m ? m[0].slice(1) : '<url>'; // de la URL solo queda archivo:línea:columna
    })
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
    .replace(/#\/[^\s)'"]*/g, '#<ruta>')
    .replace(/\b[A-Za-z0-9_-]{20,}\b/g, '<id>')
    .slice(0, max);
}

export function buildReport(err: unknown, kind: ErrorReport['kind'], version: string, platform: ErrorReport['platform'], now: number): ErrorReport {
  const e = err instanceof Error ? err : null;
  const message = scrub(e ? `${e.name}: ${e.message}` : typeof err === 'string' ? err : 'Error sin detalle', 300);
  return { at: now, kind, message, stack: scrub(e?.stack ?? '', 2000), version: version.slice(0, 20), platform };
}

const listeners = new Set<() => void>();
export const reportsOn = () => localStorage.getItem(KEY) === '1';
/** Solo tiene sentido con servidor (modo nube). */
export const ERROR_REPORTS_AVAILABLE = Boolean(import.meta.env.VITE_FIREBASE_PROJECT_ID && import.meta.env.VITE_FIREBASE_API_KEY);

export function setReportsConsent(on: boolean) {
  localStorage.setItem(KEY, on ? '1' : '0');
  listeners.forEach((f) => f());
}

export function useReportsConsent(): boolean {
  const [on, set] = useState(reportsOn);
  useEffect(() => {
    const f = () => set(reportsOn());
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return on;
}

let wired = false;
const sent = new Set<string>();

/** Engancha los errores globales una sola vez; cada uno se manda solo si el permiso está activo en ese momento. */
export function initErrorReports(repo: Repo) {
  if (wired || repo.mode !== 'cloud') return;
  wired = true;
  const handle = (err: unknown, kind: ErrorReport['kind']) => {
    if (!reportsOn() || sent.size >= MAX_PER_SESSION) return;
    const r = buildReport(err, kind, String(import.meta.env.VITE_APP_VERSION ?? ''), isNative() ? 'android' : 'web', Date.now());
    const key = `${r.message}|${r.stack.split('\n')[1] ?? ''}`;
    if (sent.has(key)) return;
    sent.add(key);
    void repo.reportError(r).catch(() => {}); // si falla el informe, no hacer ruido
  };
  window.addEventListener('error', (e) => handle(e.error ?? e.message, 'error'));
  window.addEventListener('unhandledrejection', (e) => handle(e.reason, 'rejection'));
}
