import { deleteDocument, getDocument, queryDue, sendPush, serviceToken, setNumber, setTokens, verifyIdToken, type Env } from './google';
import { asLang, asStrings, buildNotification, buildReminder, isFresh, nextReminderAt, parseNotifyRequest, parseReminder, recipientsOf, shouldNotify, type Lang, type TokenKind } from './logic';

/**
 * Worker de avisos push de Tabsy (Cloudflare Workers, plan gratis: 100 000 pedidos por día).
 *
 * POST /notify  { groupId, eventId, count }   Authorization: Bearer <ID token de Firebase>
 *   1. Verifica quién llama (ID token de Firebase Auth).
 *   2. Comprueba que esté en el grupo, que el evento sea suyo y reciente.
 *   3. Manda el aviso a los teléfonos de los demás miembros (pushTokens/{uid}), en su idioma.
 * No guarda nada; solo lee Firestore con la cuenta de servicio y borra tokens muertos.
 */
const DEFAULT_ORIGINS = ['https://localhost', 'capacitor://localhost'];

function cors(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allowed = [...DEFAULT_ORIGINS, `https://${env.PROJECT_ID}.web.app`, `https://${env.PROJECT_ID}.firebaseapp.com`, ...(env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim())];
  return allowed.includes(origin)
    ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'authorization, content-type', vary: 'origin' }
    : {};
}

const json = (status: number, body: unknown, headers: Record<string, string>) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const h = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/notify') return json(404, { error: 'not found' }, h);

    const idToken = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    const uid = await verifyIdToken(idToken, env.PROJECT_ID);
    if (!uid) return json(401, { error: 'unauthenticated' }, h);

    const body = parseNotifyRequest(await req.json().catch(() => null));
    if (!body) return json(400, { error: 'bad request' }, h);

    const sa = await serviceToken(env);
    const group = await getDocument(env, sa, `groups/${body.groupId}`);
    const memberUids = (group?.memberUids as string[] | undefined) ?? [];
    if (!group || !memberUids.includes(uid)) return json(403, { error: 'forbidden' }, h);

    const ev = await getDocument(env, sa, `groups/${body.groupId}/activity/${body.eventId}`);
    const actor = ev?.actor as { uid?: string; name?: string } | undefined;
    if (!ev || actor?.uid !== uid || !isFresh(Number(ev.at), Date.now())) return json(403, { error: 'forbidden' }, h);

    const changes = Array.isArray(ev.changes) ? (ev.changes as { field?: unknown }[]) : [];
    const changedFields = changes.map((c) => c?.field).filter((f): f is string => typeof f === 'string');
    if (!shouldNotify({ type: String(ev.type), changedFields })) return json(200, { sent: 0 }, h);

    let sent = 0;
    for (const to of recipientsOf(memberUids, uid))
      sent += await pushTo(env, sa, to, body.groupId, (lang) =>
        buildNotification(
          { type: String(ev.type), actorName: actor.name ?? '', title: String(ev.title ?? ''), amount: typeof ev.amount === 'number' ? ev.amount : undefined, changedFields },
          { name: String(group.name ?? ''), emoji: String(group.emoji ?? ''), currency: String(group.currency ?? 'EUR') },
          body.count,
          lang,
        ),
      );
    return json(200, { sent }, h);
  },

  /**
   * Recordatorios programados (Tabsy+), cada 15 minutos (wrangler.toml → [triggers]).
   * Lee reminders/* vencidos, comprueba que quien lo creó siga teniendo Tabsy+ y esté en el grupo,
   * avisa (a sí mismo o al resto del grupo) y lo reprograma o lo borra si era de una vez.
   */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    const now = Date.now();
    const sa = await serviceToken(env);
    // Interruptor remoto: sin config/app, Tabsy+ es para todos (igual que en la app y en las reglas).
    const config = await getDocument(env, sa, 'config/app');
    for (const { path, data } of await queryDue(env, sa, 'reminders', 'at', now)) {
      const r = parseReminder(data);
      try {
        if (!r) {
          await deleteDocument(env, sa, path);
          continue;
        }
        const [ent, group] = await Promise.all([getDocument(env, sa, `entitlements/${r.uid}`), getDocument(env, sa, `groups/${r.groupId}`)]);
        const forAll = config === null || config.plusForAll !== false;
        const memberUids = (group?.memberUids as string[] | undefined) ?? [];
        if (!(ent?.plus || forAll) || !group || !memberUids.includes(r.uid)) {
          await deleteDocument(env, sa, path);
          continue;
        }
        const links = (group.links as Record<string, string> | undefined) ?? {};
        const members = (group.members as { id: string; name: string }[] | undefined) ?? [];
        const who = members.find((m) => m.id === links[r.uid])?.name ?? '';
        const g = { name: String(group.name ?? ''), emoji: String(group.emoji ?? '') };
        const to = r.target === 'me' ? [r.uid] : recipientsOf(memberUids, r.uid);
        for (const u of to) await pushTo(env, sa, u, r.groupId, (lang) => buildReminder(r, who, g, lang));
        const next = nextReminderAt(r.at, r.every, now);
        if (next === null) await deleteDocument(env, sa, path);
        else await setNumber(env, sa, path, 'at', next);
      } catch (e) {
        console.warn('reminder', path, e);
      }
    }
  },
};

/** Manda un aviso a todos los teléfonos de una cuenta, en su idioma; limpia los tokens muertos. */
async function pushTo(env: Env, sa: string, to: string, groupId: string, make: (lang: Lang) => { title: string; body: string } | null): Promise<number> {
  const doc = await getDocument(env, sa, `pushTokens/${to}`);
  const lists: { field: 'tokens' | 'webTokens'; kind: TokenKind; tokens: string[] }[] = [
    { field: 'tokens', kind: 'native', tokens: asStrings(doc?.tokens) },
    { field: 'webTokens', kind: 'web', tokens: asStrings(doc?.webTokens) },
  ];
  if (!lists.some((l) => l.tokens.length)) return 0;
  const n = make(asLang(doc?.lang));
  if (!n) return 0; // este evento no se avisa a nadie: no cortar el resto
  let sent = 0;
  for (const l of lists) {
    const alive: string[] = [];
    for (const t of l.tokens) {
      if (await sendPush(env, sa, t, { ...n, groupId }, l.kind)) {
        alive.push(t);
        sent++;
      }
    }
    if (alive.length !== l.tokens.length) await setTokens(env, sa, to, l.field, alive);
  }
  return sent;
}
