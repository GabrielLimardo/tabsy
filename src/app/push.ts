import { useEffect, useState } from 'react';
import type { Repo } from '../data/repo';
import type { ActivityEvent } from '../domain/types';
import { lang } from '../i18n/i18n';
import { track } from './analytics';
import { isNative } from './native';

/**
 * Avisos push ("Gabo agregó Súper · 30 €"), gratis:
 *  - Cada teléfono que los activa guarda su token de Firebase Cloud Messaging en pushTokens/{uid}.
 *  - Después de cada cambio, la app le pide al Worker de Cloudflare (VITE_PUSH_URL, ver push-worker/)
 *    que avise a los demás del grupo. El Worker comprueba quién eres y que estés en el grupo, y manda los avisos.
 * Sin VITE_PUSH_URL no se manda nada. Recibir funciona:
 *  - En el APK (necesita google-services.json), con el token nativo en pushTokens/{uid}.tokens.
 *  - En la web (escritorio, Android o PWA instalada en iPhone con iOS 16.4+), con el token web en pushTokens/{uid}.webTokens.
 *    Necesita VITE_FIREBASE_VAPID_KEY y VITE_FIREBASE_MESSAGING_SENDER_ID, y el service worker public/firebase-messaging-sw.js.
 */
const PUSH_URL = (import.meta.env.VITE_PUSH_URL as string | undefined)?.replace(/\/$/, '');
const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
const WEB_SW = '/firebase-messaging-sw.js';
const WEB_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

/** El navegador sabe de avisos push (en iPhone solo si la web está añadida a inicio). */
const webCapable = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const webConfigured = Boolean(PUSH_URL && VAPID_KEY && import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);

export const PUSH_AVAILABLE = Boolean(PUSH_URL) && (isNative() || (webConfigured && webCapable()));
/** iPhone/iPad en Safari sin instalar: iOS solo da avisos a la web añadida a inicio. */
export const PUSH_NEEDS_INSTALL =
  !isNative() && webConfigured && !webCapable() && typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent) && !('standalone' in navigator && navigator.standalone === true);

const ON_KEY = 'tabsy:push';
const TOKEN_KEY = 'tabsy:pushToken';
const NOTIFY: ActivityEvent['type'][] = ['expense.created', 'expense.updated', 'expense.deleted', 'expense.restored', 'expense.commented', 'member.joined', 'group.updated'];
/** Ediciones del grupo que se avisan (misma regla que push-worker/src/logic.ts). Archivar, emoji, color, avatares y votos de borrado no. */
const NOTIFY_GROUP_FIELDS = ['name', 'members', 'budget', 'recurring'];
const notifies = (ev: ActivityEvent) => NOTIFY.includes(ev.type) && (ev.type !== 'group.updated' || (ev.changes ?? []).some((c) => NOTIFY_GROUP_FIELDS.includes(c.field)));

// ── Mandar ──────────────────────────────────────────────────────────────

/** Cambios seguidos en un grupo (p. ej. gastos fijos o "saldar todo") van juntos en un solo aviso. */
const pending = new Map<string, { eventId: string; count: number; timer: ReturnType<typeof setTimeout> }>();
const DEBOUNCE_MS = 4000;

export function queuePush(groupId: string, ev: ActivityEvent, idToken: () => Promise<string | null>) {
  if (!PUSH_URL || !notifies(ev)) return;
  const prev = pending.get(groupId);
  if (prev) clearTimeout(prev.timer);
  const count = (prev?.count ?? 0) + 1;
  const timer = setTimeout(() => {
    pending.delete(groupId);
    void send(groupId, ev.id, count, idToken);
  }, DEBOUNCE_MS);
  pending.set(groupId, { eventId: ev.id, count, timer });
}

async function send(groupId: string, eventId: string, count: number, idToken: () => Promise<string | null>) {
  try {
    const token = await idToken();
    if (!token) return;
    await fetch(`${PUSH_URL}/notify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ groupId, eventId, count }),
    });
  } catch (e) {
    console.warn('push', e); // sin conexión o Worker caído: el cambio igual se guardó
  }
}

// ── Recibir (APK) ───────────────────────────────────────────────────────

const listeners = new Set<() => void>();
export const pushOn = () => localStorage.getItem(ON_KEY) === '1';

export function usePushOn(): boolean {
  const [on, set] = useState(pushOn);
  useEffect(() => {
    const f = () => set(pushOn());
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return on;
}

let wired = false;
/** Escucha el token y los toques en los avisos (abre el grupo). Se llama al arrancar y al activar. */
async function wire(repo: Repo) {
  if (wired) return;
  wired = true;
  const { PushNotifications } = await import('@capacitor/push-notifications');
  await PushNotifications.addListener('registration', ({ value }) => {
    localStorage.setItem(TOKEN_KEY, value);
    void repo.savePushToken(value, lang(), true);
  });
  await PushNotifications.addListener('registrationError', (e) => console.warn('push registration', e));
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const gid = (notification.data as Record<string, string> | undefined)?.groupId;
    if (gid) location.hash = `#/g/${gid}?tab=activity`;
  });
}

// ── Recibir (web) ───────────────────────────────────────────────────────

/** Token de FCM de este navegador (null si no hay permiso). Registra el service worker de avisos si hace falta. */
async function webToken(): Promise<string | null> {
  const { getApp } = await import('firebase/app');
  const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
  if (!(await isSupported())) return null;
  const reg = await navigator.serviceWorker.register(WEB_SW, { scope: WEB_SW_SCOPE });
  await navigator.serviceWorker.ready;
  return (await getToken(getMessaging(getApp()), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg })) || null;
}

async function registerWeb(repo: Repo): Promise<boolean> {
  const token = await webToken();
  if (!token) return false;
  const old = localStorage.getItem(TOKEN_KEY);
  localStorage.setItem(TOKEN_KEY, token);
  if (old && old !== token) await repo.savePushToken(old, lang(), false, 'web').catch(() => {});
  await repo.savePushToken(token, lang(), true, 'web');
  return true;
}

/** Al abrir la app: si los avisos están activados, renueva el token (Google lo cambia a veces). */
export async function initPush(repo: Repo) {
  if (!PUSH_AVAILABLE || !pushOn()) return;
  if (!isNative()) {
    if (Notification.permission === 'granted') await registerWeb(repo);
    return;
  }
  await wire(repo);
  const { PushNotifications } = await import('@capacitor/push-notifications');
  await PushNotifications.register();
}

/** Activa los avisos: pide permiso y registra el dispositivo. Devuelve false si no hay permiso. */
export async function enablePush(repo: Repo): Promise<boolean> {
  if (!PUSH_AVAILABLE) return false;
  if (!isNative()) {
    if ((await Notification.requestPermission()) !== 'granted') return false;
    try {
      if (!(await registerWeb(repo))) return false;
    } catch (e) {
      console.warn('push web', e);
      return false;
    }
    localStorage.setItem(ON_KEY, '1');
    listeners.forEach((f) => f());
    track('push_enabled');
    return true;
  }
  const { PushNotifications } = await import('@capacitor/push-notifications');
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
  if (perm.receive !== 'granted') return false;
  await wire(repo);
  await PushNotifications.register();
  localStorage.setItem(ON_KEY, '1');
  listeners.forEach((f) => f());
  track('push_enabled');
  return true;
}

export async function disablePush(repo: Repo) {
  const token = localStorage.getItem(TOKEN_KEY);
  localStorage.removeItem(ON_KEY);
  listeners.forEach((f) => f());
  const native = isNative();
  if (token) await repo.savePushToken(token, lang(), false, native ? 'native' : 'web').catch(() => {});
  if (!PUSH_AVAILABLE) return;
  if (native) {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    await PushNotifications.unregister().catch(() => {});
  } else {
    const { getApp } = await import('firebase/app');
    const { getMessaging, deleteToken } = await import('firebase/messaging');
    await deleteToken(getMessaging(getApp())).catch(() => {});
  }
}
