import { useEffect, useState } from 'react';
import { t } from '../i18n/i18n';
import { toast } from '../ui/ui';

/**
 * Publicidad y Tabsy Pro, preparados pero apagados.
 *
 * VITE_ADS (en .env / .env.android):
 *  - sin valor u "off": no se muestra nada (así sale hoy).
 *  - "preview": se ven recuadros "Publicidad" donde irían los anuncios, para revisar dónde quedan.
 *  - "on": anuncios reales. Falta conectar AdMob (ver docs/publicidad-y-pro.md); hasta entonces se comporta como "off".
 *
 * Pro: por ahora se guarda en el dispositivo (`tabsy:pro`). Cuando esté la compra en Google Play,
 * la compra confirmada es la que llama a setPro(true).
 */
type AdsMode = 'off' | 'preview' | 'on';
export const ADS_MODE: AdsMode = (['preview', 'on'] as const).find((m) => m === import.meta.env.VITE_ADS) ?? 'off';

/** Lugares con publicidad: solo pantallas de consulta, nunca donde se carga o se revisa un gasto. */
export type AdPlace = 'home' | 'stats';
/** Momentos para un anuncio de pantalla completa: como mucho al cerrar un viaje. */
export type InterstitialMoment = 'trip-finished';

/**
 * Qué trae Pro. "Sin publicidad" seguro; el resto lo define Gabo más adelante.
 * Cada texto en español pasa por t() al mostrarlo (agregar su traducción en dict.ts).
 */
export const PRO_FEATURES: string[] = ['Sin publicidad'];
/** Precio a mostrar mientras no esté la compra en Play (null = "Próximamente"). */
export const PRO_PRICE: string | null = null;

const PRO_KEY = 'tabsy:pro';
const listeners = new Set<() => void>();

export function isPro(): boolean {
  return localStorage.getItem(PRO_KEY) === '1';
}

export function setPro(on: boolean) {
  if (on) localStorage.setItem(PRO_KEY, '1');
  else localStorage.removeItem(PRO_KEY);
  listeners.forEach((f) => f());
}

export function usePro(): boolean {
  const [pro, setState] = useState(isPro);
  useEffect(() => {
    const f = () => setState(isPro());
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  return pro;
}

/** ¿Hay que mostrar publicidad? Nunca a quien tiene Pro. */
export const adsVisible = (pro: boolean) => !pro && ADS_MODE === 'preview';

/** Banner chico al pie de una pantalla de consulta. */
export function AdSlot({ place }: { place: AdPlace }) {
  const pro = usePro();
  if (!adsVisible(pro)) return null;
  return (
    <aside className="ad-slot" data-place={place}>
      <span className="ad-label">{t('Publicidad')}</span>
      <a href="#/pro" className="ad-remove">
        {t('Quitar anuncios')}
      </a>
    </aside>
  );
}

/** Anuncio de pantalla completa en un momento puntual (como mucho uno por viaje cerrado). */
export function maybeInterstitial(moment: InterstitialMoment) {
  if (!adsVisible(isPro())) return;
  toast(`${t('Publicidad')} · ${moment}`);
}
