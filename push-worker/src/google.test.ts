import { afterEach, describe, expect, it, vi } from 'vitest';
import { serviceToken, verifyIdToken, type Env } from './google';

const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } as const;
const b64url = (b: ArrayBuffer | Uint8Array | string) =>
  Buffer.from(typeof b === 'string' ? b : b instanceof Uint8Array ? b : new Uint8Array(b))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

async function keyPair() {
  return crypto.subtle.generateKey({ ...alg, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
}

async function jwt(priv: CryptoKey, header: object, claims: object) {
  const data = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  return `${data}.${b64url(await crypto.subtle.sign(alg, priv, new TextEncoder().encode(data)))}`;
}

afterEach(() => vi.unstubAllGlobals());

describe('worker de avisos: identidad', () => {
  it('acepta un ID token firmado por Google para este proyecto y rechaza los demás', async () => {
    const { privateKey, publicKey } = await keyPair();
    const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'cache-control': 'max-age=60' } })));
    const now = Math.floor(Date.now() / 1000);
    const ok = { aud: 'tabsy-2b313', iss: 'https://securetoken.google.com/tabsy-2b313', sub: 'uid-gabo', iat: now - 10, exp: now + 3000 };
    const head = { alg: 'RS256', kid: 'k1' };

    expect(await verifyIdToken(await jwt(privateKey, head, ok), 'tabsy-2b313')).toBe('uid-gabo');
    expect(await verifyIdToken(await jwt(privateKey, head, { ...ok, aud: 'otro' }), 'tabsy-2b313')).toBeNull();
    expect(await verifyIdToken(await jwt(privateKey, head, { ...ok, exp: now - 1 }), 'tabsy-2b313')).toBeNull();
    expect(await verifyIdToken(await jwt(privateKey, { ...head, kid: 'otra' }, ok), 'tabsy-2b313')).toBeNull();
    const other = await keyPair();
    expect(await verifyIdToken(await jwt(other.privateKey, head, ok), 'tabsy-2b313')).toBeNull(); // firma falsa
    expect(await verifyIdToken('basura', 'tabsy-2b313')).toBeNull();
  });

  it('pide el token de la cuenta de servicio con un JWT bien firmado (y lo reutiliza)', async () => {
    const { privateKey, publicKey } = await keyPair();
    const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', privateKey)).toString('base64');
    // Como viene en el JSON de Google: con "\n" escritos como texto.
    const pem = `-----BEGIN PRIVATE KEY-----\\n${pkcs8.match(/.{1,64}/g)!.join('\\n')}\\n-----END PRIVATE KEY-----\\n`;
    const env: Env = { PROJECT_ID: 'tabsy-2b313', SA_EMAIL: 'push@tabsy.iam.gserviceaccount.com', SA_PRIVATE_KEY: pem };
    let assertion = '';
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      assertion = new URLSearchParams(String(init?.body)).get('assertion') ?? '';
      return new Response(JSON.stringify({ access_token: 'ya29.token', expires_in: 3600 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await serviceToken(env)).toBe('ya29.token');
    expect(await serviceToken(env)).toBe('ya29.token');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [h, c, s] = assertion.split('.');
    const fromB64 = (x: string) => Buffer.from(x.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    expect(await crypto.subtle.verify(alg, publicKey, fromB64(s), new TextEncoder().encode(`${h}.${c}`))).toBe(true);
    const claims = JSON.parse(fromB64(c).toString());
    expect(claims).toMatchObject({ iss: env.SA_EMAIL, aud: 'https://oauth2.googleapis.com/token' });
    expect(claims.scope).toContain('firebase.messaging');
  });
});
