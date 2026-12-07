import { useEffect, useState } from 'react';

/** Router mínimo por hash (#/g/abc): funciona igual en el navegador, en la PWA instalada y en hosting estático. */

export interface Route {
  path: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const raw = location.hash.replace(/^#\/?/, '');
  const [p, q = ''] = raw.split('?');
  return { path: p.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => {
      setRoute(parse());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(to: string, replace = false) {
  const hash = '#' + (to.startsWith('/') ? to : '/' + to);
  if (replace) {
    history.replaceState(null, '', hash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else location.hash = hash;
}

export function back(fallback = '/') {
  if (history.length > 1) history.back();
  else go(fallback, true);
}

/**
 * Dirección pública de la app para armar links que se mandan a otras personas.
 * Dentro del APK location.origin es https://localhost, que no le sirve a nadie más:
 * por eso, si existe VITE_PUBLIC_URL (la web publicada), se usa esa.
 */
export function publicBase(): string {
  const env = import.meta.env.VITE_PUBLIC_URL as string | undefined;
  return env ? env.replace(/\/?$/, '/') : `${location.origin}${location.pathname}`;
}

/** Link de invitación: grupo + código del link (cada código tiene usos contados). */
export function inviteUrl(groupId: string, code: string): string {
  return `${publicBase()}#/join/${groupId}/${code}`;
}

/** Link directo a un grupo (solo lo abre quien ya es miembro). */
export function groupUrl(groupId: string): string {
  return `${publicBase()}#/g/${groupId}`;
}
