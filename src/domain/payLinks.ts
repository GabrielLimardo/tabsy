import type { Cents } from './types';

export interface PayLink {
  /** Nombre del servicio, para el botón ("PayPal", "Revolut"…). */
  service: string;
  url: string;
}

/**
 * Si el alias para cobrar de alguien es un enlace de pago (PayPal.me, Revolut, Mercado Pago, Wise o
 * cualquier https://), devuelve a dónde abrir para pagarle. PayPal.me acepta el importe en el enlace.
 * Bizum, CBU o IBAN no tienen enlace: esos se siguen copiando.
 */
export function payLink(alias: string | undefined, amount: Cents, currency: string): PayLink | null {
  const raw = alias?.trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : /^(www\.)?(paypal\.me|revolut\.me|mpago\.la|link\.mercadopago\.[a-z.]+|wise\.com\/pay)\//i.test(raw) ? `https://${raw}` : null;
  if (!withScheme) return null;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (host === 'paypal.me') {
    const user = url.pathname.split('/').filter(Boolean)[0];
    if (!user) return null;
    const value = (amount / 100).toFixed(2);
    return { service: 'PayPal', url: `https://paypal.me/${encodeURIComponent(user)}/${value}${currency}` };
  }
  if (host === 'revolut.me') return { service: 'Revolut', url: url.toString() };
  if (host === 'mpago.la' || host.startsWith('link.mercadopago.')) return { service: 'Mercado Pago', url: url.toString() };
  if (host === 'wise.com') return { service: 'Wise', url: url.toString() };
  return { service: host, url: url.toString() };
}
