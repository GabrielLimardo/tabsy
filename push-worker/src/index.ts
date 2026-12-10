import { getDocument, sendPush, serviceToken, setTokens, verifyIdToken, type Env } from './google';
import { asLang, asStrings, buildNotification, isFresh, parseNotifyRequest, recipientsOf, shouldNotify, type TokenKind } from './logic';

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
    for (const to of recipientsOf(memberUids, uid)) {
      const doc = await getDocument(env, sa, `pushTokens/${to}`);
      const lists: { field: 'tokens' | 'webTokens'; kind: TokenKind; tokens: string[] }[] = [
        { field: 'tokens', kind: 'native', tokens: asStrings(doc?.tokens) },
        { field: 'webTokens', kind: 'web', tokens: asStrings(doc?.webTokens) },
      ];
      if (!lists.some((l) => l.tokens.length)) continue;
      const n = buildNotification(
        { type: String(ev.type), actorName: actor.name ?? '', title: String(ev.title ?? ''), amount: typeof ev.amount === 'number' ? ev.amount : undefined, changedFields },
        { name: String(group.name ?? ''), emoji: String(group.emoji ?? ''), currency: String(group.currency ?? 'EUR') },
        body.count,
        asLang(doc?.lang),
      );
      if (!n) continue; // este evento no se avisa a nadie: no cortar el resto
      for (const l of lists) {
        const alive: string[] = [];
        for (const t of l.tokens) {
          if (await sendPush(env, sa, t, { ...n, groupId: body.groupId }, l.kind)) {
            alive.push(t);
            sent++;
          }
        }
        if (alive.length !== l.tokens.length) await setTokens(env, sa, to, l.field, alive);
      }
    }
    return json(200, { sent }, h);
  },
};
