/** Partes del Worker sin red: leer documentos de Firestore (REST) y armar el texto del aviso. */

// ── Valores de Firestore REST → JSON común ──────────────────────────────

export type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { mapValue: { fields?: Record<string, FsValue> } }
  | { arrayValue: { values?: FsValue[] } };

export function decodeValue(v: FsValue): unknown {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return decodeFields(v.mapValue.fields ?? {});
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decodeValue);
  return undefined;
}

export function decodeFields(fields: Record<string, FsValue>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decodeValue(v)]));
}

// ── Pedido de la app ────────────────────────────────────────────────────

export interface NotifyRequest {
  groupId: string;
  eventId: string;
  count: number;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Valida el cuerpo del pedido; null si no sirve (ids con caracteres raros, cantidad absurda…). */
export function parseNotifyRequest(body: unknown): NotifyRequest | null {
  const b = body as Partial<NotifyRequest> | null;
  if (!b || typeof b.groupId !== 'string' || typeof b.eventId !== 'string') return null;
  if (!ID.test(b.groupId) || !ID.test(b.eventId)) return null;
  const count = Number.isInteger(b.count) && (b.count as number) >= 1 ? Math.min(b.count as number, 99) : 1;
  return { groupId: b.groupId, eventId: b.eventId, count };
}

/** A quiénes avisar: los demás del grupo (nunca a quien hizo el cambio). */
export const recipientsOf = (memberUids: string[], actorUid: string) => [...new Set(memberUids)].filter((u) => u !== actorUid);

/** Un evento viejo no se avisa (evita que alguien reenvíe pedidos para molestar). */
export const isFresh = (at: number, now: number, maxAgeMs = 10 * 60_000) => at <= now + 60_000 && now - at <= maxAgeMs;

// ── Texto del aviso ─────────────────────────────────────────────────────

export type Lang = 'es' | 'en' | 'it' | 'fr' | 'de' | 'pt';
const LOCALE: Record<Lang, string> = { es: 'es-ES', en: 'en-GB', it: 'it-IT', fr: 'fr-FR', de: 'de-DE', pt: 'pt-PT' };

type Kind = 'expense.created' | 'expense.updated' | 'expense.deleted' | 'expense.restored' | 'expense.commented' | 'member.joined' | 'group.updated' | 'many';
const TEXTS: Record<Lang, Record<Kind, string>> = {
  es: { 'expense.commented': '{who} comentó «{title}»', 'expense.created': '{who} agregó «{title}»{amount}', 'expense.updated': '{who} editó «{title}»', 'expense.deleted': '{who} borró «{title}»{amount}', 'expense.restored': '{who} restauró «{title}»', 'member.joined': '{who} se unió al grupo', 'group.updated': '{who} editó el grupo', many: '{who} hizo {n} cambios' },
  en: { 'expense.commented': '{who} commented on “{title}”', 'expense.created': '{who} added “{title}”{amount}', 'expense.updated': '{who} edited “{title}”', 'expense.deleted': '{who} deleted “{title}”{amount}', 'expense.restored': '{who} restored “{title}”', 'member.joined': '{who} joined the group', 'group.updated': '{who} edited the group', many: '{who} made {n} changes' },
  it: { 'expense.commented': '{who} ha commentato «{title}»', 'expense.created': '{who} ha aggiunto «{title}»{amount}', 'expense.updated': '{who} ha modificato «{title}»', 'expense.deleted': '{who} ha eliminato «{title}»{amount}', 'expense.restored': '{who} ha ripristinato «{title}»', 'member.joined': '{who} è entrato nel gruppo', 'group.updated': '{who} ha modificato il gruppo', many: '{who} ha fatto {n} modifiche' },
  fr: { 'expense.commented': '{who} a commenté « {title} »', 'expense.created': '{who} a ajouté « {title} »{amount}', 'expense.updated': '{who} a modifié « {title} »', 'expense.deleted': '{who} a supprimé « {title} »{amount}', 'expense.restored': '{who} a restauré « {title} »', 'member.joined': '{who} a rejoint le groupe', 'group.updated': '{who} a modifié le groupe', many: '{who} a fait {n} modifications' },
  de: { 'expense.commented': '{who} hat „{title}“ kommentiert', 'expense.created': '{who} hat „{title}“ hinzugefügt{amount}', 'expense.updated': '{who} hat „{title}“ bearbeitet', 'expense.deleted': '{who} hat „{title}“ gelöscht{amount}', 'expense.restored': '{who} hat „{title}“ wiederhergestellt', 'member.joined': '{who} ist der Gruppe beigetreten', 'group.updated': '{who} hat die Gruppe bearbeitet', many: '{who} hat {n} Änderungen gemacht' },
  pt: { 'expense.commented': '{who} comentou «{title}»', 'expense.created': '{who} adicionou «{title}»{amount}', 'expense.updated': '{who} editou «{title}»', 'expense.deleted': '{who} apagou «{title}»{amount}', 'expense.restored': '{who} restaurou «{title}»', 'member.joined': '{who} entrou no grupo', 'group.updated': '{who} editou o grupo', many: '{who} fez {n} alterações' },
};

export interface EventInfo {
  type: string;
  actorName: string;
  title: string;
  amount?: number; // céntimos
  /** Campos que cambió una edición del grupo (ver FieldChange en la app). */
  changedFields?: string[];
}

/**
 * Qué ediciones del grupo se avisan. Criterio conservador: solo lo que cambia el grupo para todos
 * (nombre, participantes, presupuesto, gastos fijos). No se avisa por archivar/desarchivar (es global y
 * ruidoso), ni por emoji, color, avatares, categorías u otros ajustes, ni por votos de borrado (sin cambios).
 * La app aplica la misma regla en src/app/push.ts: si se cambia una, cambiar la otra.
 */
export const NOTIFY_GROUP_FIELDS = ['name', 'members', 'budget', 'recurring'];
export const groupChangeNotifies = (fields: string[] | undefined) => (fields ?? []).some((f) => NOTIFY_GROUP_FIELDS.includes(f));

/** ¿Este evento se avisa? Los demás tipos sí; group.updated solo si tocó algo relevante. */
export const shouldNotify = (ev: Pick<EventInfo, 'type' | 'changedFields'>) => ev.type !== 'group.updated' || groupChangeNotifies(ev.changedFields);

export const asLang = (l: unknown): Lang => (typeof l === 'string' && l in TEXTS ? (l as Lang) : 'es');

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Título = grupo; cuerpo = qué pasó, en el idioma de quien recibe. null si ese tipo de evento no se avisa. */
export function buildNotification(ev: EventInfo, group: { name: string; emoji: string; currency: string }, count: number, lang: Lang): { title: string; body: string } | null {
  if (!shouldNotify(ev)) return null;
  const kind: Kind | null = count > 1 ? 'many' : ev.type in TEXTS.es && ev.type !== 'many' ? (ev.type as Kind) : null;
  if (!kind) return null;
  const amount =
    ev.amount != null && (kind === 'expense.created' || kind === 'expense.deleted')
      ? ` · ${new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: group.currency }).format(ev.amount / 100)}`
      : '';
  const body = TEXTS[lang][kind]
    .replace('{who}', clip(ev.actorName || '?', 40))
    .replace('{title}', clip(ev.title || '—', 60))
    .replace('{amount}', amount)
    .replace('{n}', String(count));
  return { title: clip(`${group.emoji} ${group.name}`.trim(), 60), body };
}

// ── Mensaje FCM (HTTP v1) ────────────────────────────────────────────────

export type TokenKind = 'native' | 'web';

/**
 * Cuerpo de `messages:send`. En el APK va con `notification` (lo pinta Android). En la web va solo con `data`:
 * el service worker (public/firebase-messaging-sw.js) arma la notificación, así funciona igual en Chrome, Firefox y Safari (iPhone).
 */
export function buildFcmMessage(to: string, n: { title: string; body: string; groupId: string }, kind: TokenKind, webOrigin: string) {
  if (kind === 'web') {
    return {
      message: {
        token: to,
        data: { title: n.title, body: n.body, groupId: n.groupId, url: `${webOrigin}/#/g/${n.groupId}?tab=activity` },
        webpush: { headers: { Urgency: 'high', TTL: '86400' } },
      },
    };
  }
  return {
    message: {
      token: to,
      notification: { title: n.title, body: n.body },
      data: { groupId: n.groupId },
      // Mismo tag por grupo: varios avisos del mismo grupo se reemplazan en vez de amontonarse.
      android: { priority: 'high', notification: { tag: n.groupId } },
    },
  };
}

/** Lista de tokens de un documento de Firestore (ignora lo que no sea texto). */
export const asStrings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
