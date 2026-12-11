import { buildFcmMessage, decodeFields, type FsValue, type TokenKind } from './logic';

/** Llamadas a Google desde el Worker, solo con fetch y WebCrypto (sin SDK: el Worker queda chico y gratis). */

export interface Env {
  /** Id del proyecto de Firebase (p. ej. tabsy-2b313). */
  PROJECT_ID: string;
  /** Cuenta de servicio con permisos de Firestore y Cloud Messaging (client_email del JSON). */
  SA_EMAIL: string;
  /** private_key del JSON de la cuenta de servicio (secreto: `wrangler secret put SA_PRIVATE_KEY`). */
  SA_PRIVATE_KEY: string;
  /** Orígenes que pueden llamar (coma). Por defecto la web publicada y el APK (https://localhost). */
  ALLOWED_ORIGINS?: string;
}

const enc = new TextEncoder();

function b64url(data: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof data === 'string' ? enc.encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

// ── Token de la cuenta de servicio (OAuth2, JWT firmado con RS256) ───────

let saCache: { token: string; exp: number } | null = null;

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0)).buffer;
}

export async function serviceToken(env: Env): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (saCache && saCache.exp - 60 > now) return saCache.token;
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(env.SA_PRIVATE_KEY), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: env.SA_EMAIL,
      scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const sig = b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${head}.${claims}`)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${sig}` }),
  });
  if (!res.ok) throw new Error(`oauth ${res.status}`);
  const { access_token, expires_in } = (await res.json()) as { access_token: string; expires_in: number };
  saCache = { token: access_token, exp: now + expires_in };
  return access_token;
}

// ── Verificar quién llama (ID token de Firebase Auth) ───────────────────

interface Jwk extends JsonWebKey {
  kid: string;
}
let jwks: { keys: Jwk[]; until: number } | null = null;

async function googleKeys(): Promise<Jwk[]> {
  if (jwks && jwks.until > Date.now()) return jwks.keys;
  const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  if (!res.ok) throw new Error(`jwk ${res.status}`);
  const maxAge = Number(res.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] ?? 3600);
  jwks = { keys: ((await res.json()) as { keys: Jwk[] }).keys, until: Date.now() + maxAge * 1000 };
  return jwks.keys;
}

/** Devuelve el uid si el token es válido y es de este proyecto; null si no. */
export async function verifyIdToken(token: string, projectId: string): Promise<string | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0]))) as { alg: string; kid: string };
    const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1]))) as { aud: string; iss: string; exp: number; iat: number; sub: string };
    if (header.alg !== 'RS256') return null;
    const jwk = (await googleKeys()).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
    const now = Math.floor(Date.now() / 1000);
    if (!ok || claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (claims.exp < now || claims.iat > now + 60 || !claims.sub) return null;
    return claims.sub;
  } catch {
    return null;
  }
}

// ── Firestore REST ──────────────────────────────────────────────────────

const docUrl = (env: Env, path: string) => `https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents/${path}`;

export async function getDocument(env: Env, token: string, path: string): Promise<Record<string, unknown> | null> {
  const res = await fetch(docUrl(env, path), { headers: { authorization: `Bearer ${token}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`firestore ${res.status}`);
  const d = (await res.json()) as { fields?: Record<string, FsValue> };
  return decodeFields(d.fields ?? {});
}

/** Deja solo estos tokens en pushTokens/{uid} (saca los que Google dio por muertos). `tokens` = APK, `webTokens` = navegador/PWA. */
export async function setTokens(env: Env, token: string, uid: string, field: 'tokens' | 'webTokens', tokens: string[]) {
  await fetch(`${docUrl(env, `pushTokens/${uid}`)}?updateMask.fieldPaths=${field}`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ fields: { [field]: { arrayValue: { values: tokens.map((t) => ({ stringValue: t })) } } } }),
  });
}

// ── Cloud Messaging (FCM HTTP v1) ───────────────────────────────────────

/** Manda un aviso. Devuelve false si el token ya no sirve (app desinstalada, permiso retirado, etc.). */
export async function sendPush(env: Env, token: string, to: string, n: { title: string; body: string; groupId: string }, kind: TokenKind): Promise<boolean> {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${env.PROJECT_ID}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(buildFcmMessage(to, n, kind, `https://${env.PROJECT_ID}.web.app`)),
  });
  if (res.ok) return true;
  const text = await res.text();
  return !(res.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(text));
}

/** Documentos de una colección con `field <= value` (para los recordatorios vencidos). */
export async function queryDue(env: Env, token: string, collection: string, field: string, value: number, limit = 50): Promise<{ path: string; data: Record<string, unknown> }[]> {
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/${env.PROJECT_ID}/databases/(default)/documents:runQuery`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: collection }],
        where: { fieldFilter: { field: { fieldPath: field }, op: 'LESS_THAN_OR_EQUAL', value: { integerValue: String(value) } } },
        limit,
      },
    }),
  });
  if (!res.ok) throw new Error(`runQuery ${res.status}`);
  const rows = (await res.json()) as { document?: { name: string; fields?: Record<string, FsValue> } }[];
  return rows.filter((r) => r.document).map((r) => ({ path: r.document!.name.split('/documents/')[1], data: decodeFields(r.document!.fields ?? {}) }));
}

export async function deleteDocument(env: Env, token: string, path: string) {
  await fetch(docUrl(env, path), { method: 'DELETE', headers: { authorization: `Bearer ${token}` } });
}

/** Cambia un número de un documento (la próxima vez de un recordatorio). */
export async function setNumber(env: Env, token: string, path: string, field: string, value: number) {
  await fetch(`${docUrl(env, path)}?updateMask.fieldPaths=${field}`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ fields: { [field]: { integerValue: String(value) } } }),
  });
}
