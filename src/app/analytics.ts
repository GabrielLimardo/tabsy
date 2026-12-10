import { useEffect, useState } from 'react';

/**
 * Estadísticas de uso anónimas con Google Analytics para Firebase (gratis), para saber qué funciones
 * se usan antes de decidir qué va en Pro.
 *
 * - Apagadas por defecto: solo se mandan si la persona dice que sí (bienvenida o Perfil). En Europa
 *   el consentimiento es obligatorio.
 * - Nunca se manda nada personal: ni nombres, ni títulos, ni importes, ni ids de grupos o gastos.
 *   Solo el nombre del evento ("expense_added") y opciones sueltas (p. ej. split: "days").
 * - Sin publicidad personalizada (ad_* denegado).
 * - Necesita VITE_FIREBASE_MEASUREMENT_ID (Analytics activado en el proyecto de Firebase). Sin eso,
 *   o en modo local, no hace nada.
 */
const KEY = 'tabsy:analytics';
export const ANALYTICS_AVAILABLE = Boolean(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID && import.meta.env.VITE_FIREBASE_PROJECT_ID);

/** Eventos permitidos: una lista cerrada, para no mandar por error algo que no corresponde. */
export type UsageEvent =
  | 'expense_added'
  | 'payment_recorded'
  | 'settle_all'
  | 'reminder_sent'
  | 'trip_finished'
  | 'export_pdf'
  | 'export_excel'
  | 'qr_shown'
  | 'demo_created'
  | 'backup_exported'
  | 'backup_restored'
  | 'ocr_installed'
  | 'receipt_scanned'
  | 'theme_changed'
  | 'pro_viewed'
  | 'push_enabled';

type Params = Record<string, string | number | boolean>;

const listeners = new Set<() => void>();
export const analyticsConsent = () => localStorage.getItem(KEY) === '1';
/** Ya respondió (sí o no): la bienvenida no vuelve a preguntar. */
export const analyticsAsked = () => localStorage.getItem(KEY) !== null;

let ready: Promise<((name: string, params?: Params) => void) | null> | null = null;

function load() {
  if (!ready)
    ready = (async () => {
      const [{ getApp, getApps }, an] = await Promise.all([import('firebase/app'), import('firebase/analytics')]);
      if (!getApps().length || !(await an.isSupported())) return null;
      an.setConsent({ analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
      const a = an.initializeAnalytics(getApp(), { config: { allow_google_signals: false, allow_ad_personalization_signals: false } });
      return (name: string, params?: Params) => an.logEvent(a, name, params);
    })().catch(() => null);
  return ready;
}

export function setAnalyticsConsent(on: boolean) {
  localStorage.setItem(KEY, on ? '1' : '0');
  if (ready)
    void import('firebase/analytics').then(({ getAnalytics, setAnalyticsCollectionEnabled }) => {
      try {
        setAnalyticsCollectionEnabled(getAnalytics(), on);
      } catch {
        /* todavía no se había iniciado */
      }
    });
  listeners.forEach((f) => f());
}

export function useAnalyticsConsent(): boolean {
  const [on, set] = useState(analyticsConsent);
  useEffect(() => {
    const f = () => set(analyticsConsent());
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return on;
}

/** Anota que se usó una función. No hace nada sin consentimiento o sin Analytics configurado. */
export function track(event: UsageEvent, params?: Params) {
  if (!ANALYTICS_AVAILABLE || !analyticsConsent()) return;
  void load().then((log) => log?.(event, params));
}
