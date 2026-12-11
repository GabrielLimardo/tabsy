/**
 * Tabsy+: ventajas para quien apoya el proyecto. Nada de lo gratis se recorta.
 * Se activa con un código de compra (lo genera el mantenedor con scripts/plus-codes.mjs y lo guarda
 * en codes/{código}); cada código sirve en hasta PLUS_MAX_DEVICES instalaciones (APK, web, móvil nuevo).
 */
export interface Entitlement {
  plus: true;
  code: string;
  since: number;
}

export interface PlusCode {
  /** Instalaciones (UID anónimos) que ya lo canjearon. */
  uids: string[];
  createdAt: number;
  /** Nota interna del mantenedor (a quién se vendió, por ejemplo). */
  note?: string;
}

/** Lo que suma Tabsy+ (se muestra en el Perfil). */
export const PERKS = [
  '🎨 Temas de color e ícono alternativo',
  '⭐ Insignia de apoyo',
  '📈 Estadísticas avanzadas: comparar meses y años',
  '🧾 Comprobantes en más calidad',
  '☁️ Copia automática de tus grupos',
  '⏰ Recordatorios programados para cobrar',
  '📱 Widget de Android con tu saldo',
];

export const PLUS_MAX_DEVICES = 3;

/** Sin 0/O, 1/I/L ni 5/S: se dicta y se copia sin confusiones. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRTUVWXYZ2346789';
export const CODE_LEN = 16;

/** "tabsy-abcd efgh-…" → "ABCDEFGH…" (lo que va en codes/{id}), o null si no tiene la forma correcta. */
export function normalizeCode(input: string): string | null {
  const s = input.trim().toUpperCase().replace(/^TABSY[-\s]*/, '').replace(/[\s-]/g, '');
  if (s.length !== CODE_LEN) return null;
  for (const c of s) if (!CODE_ALPHABET.includes(c)) return null;
  return s;
}

/** "ABCDEFGHJKMNPQRT" → "TABSY-ABCD-EFGH-JKMN-PQRT" (como se muestra y se vende). */
export function formatCode(code: string): string {
  return `TABSY-${code.match(/.{1,4}/g)?.join('-') ?? code}`;
}

/** Código nuevo con números aleatorios seguros (crypto). */
export function newPlusCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const out: string[] = [];
  while (out.length < CODE_LEN) {
    for (const b of random(CODE_LEN * 2)) {
      // Rechazo para que todas las letras salgan con la misma probabilidad.
      if (b < 256 - (256 % CODE_ALPHABET.length) && out.length < CODE_LEN) out.push(CODE_ALPHABET[b % CODE_ALPHABET.length]);
    }
  }
  return out.join('');
}

/** ¿Este código todavía se puede canjear en esta instalación? Devuelve el motivo si no. */
export function redeemCheck(code: PlusCode | null, uid: string): 'ok' | 'already' | 'invalid' | 'full' {
  if (!code) return 'invalid';
  if (code.uids.includes(uid)) return 'already';
  if (code.uids.length >= PLUS_MAX_DEVICES) return 'full';
  return 'ok';
}

export const REDEEM_ERRORS = {
  invalid: 'Ese código no existe. Revisa que esté bien escrito.',
  full: 'Ese código ya se usó en {n} instalaciones, el máximo.',
  local: 'Tabsy+ necesita la sincronización en la nube.',
} as const;

/**
 * Interruptor remoto en config/app (se edita desde la consola de Firebase, sin actualizar la app):
 * - plusForAll: Tabsy+ activo para todos. Si el documento no existe, vale true (gratis para todos).
 * - plusUrl: dónde se compra un código (botón "Conseguir un código").
 */
export interface RemoteConfig {
  plusForAll?: boolean;
  plusUrl?: string;
}

export const plusForAll = (cfg: RemoteConfig | null | undefined): boolean => cfg?.plusForAll !== false;
