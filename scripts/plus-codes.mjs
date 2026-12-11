#!/usr/bin/env node
/**
 * Genera códigos de Tabsy+ y los guarda en Firestore (codes/{código}) con la cuenta de servicio.
 * Solo lo corre el mantenedor; el cliente no puede crear códigos (lo impiden las reglas).
 *
 *   node scripts/plus-codes.mjs 5 "Ko-fi pedido 123"      → crea 5 códigos y los imprime
 *   node scripts/plus-codes.mjs 5 --dry                   → solo los imprime, no guarda nada
 *
 * Credenciales (las mismas del Worker de avisos), por variables de entorno, nunca en el repositorio:
 *   TABSY_SA_KEY = ruta al JSON de la cuenta de servicio (o SA_EMAIL + SA_PRIVATE_KEY)
 */
import { createSign, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const PROJECT = process.env.PROJECT_ID || 'tabsy-2b313';
const ALPHABET = 'ABCDEFGHJKMNPQRTUVWXYZ2346789'; // igual que src/domain/plus.ts
const LEN = 16;

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const rest = args.filter((a) => a !== '--dry');
const count = Math.max(1, Math.min(200, Number(rest[0]) || 1));
const note = rest[1] ?? '';

function newCode() {
  const out = [];
  while (out.length < LEN) {
    for (const b of randomBytes(LEN * 2)) {
      if (b < 256 - (256 % ALPHABET.length) && out.length < LEN) out.push(ALPHABET[b % ALPHABET.length]);
    }
  }
  return out.join('');
}
const pretty = (c) => `TABSY-${c.match(/.{4}/g).join('-')}`;

function credentials() {
  if (process.env.TABSY_SA_KEY) {
    const j = JSON.parse(readFileSync(process.env.TABSY_SA_KEY, 'utf8'));
    return { email: j.client_email, key: j.private_key };
  }
  if (process.env.SA_EMAIL && process.env.SA_PRIVATE_KEY) return { email: process.env.SA_EMAIL, key: process.env.SA_PRIVATE_KEY.replace(/\\n/g, '\n') };
  throw new Error('Falta TABSY_SA_KEY (ruta al JSON de la cuenta de servicio) o SA_EMAIL + SA_PRIVATE_KEY.');
}

async function token({ email, key }) {
  const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const sig = createSign('RSA-SHA256').update(unsigned).sign(key).toString('base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${sig}` }),
  });
  if (!res.ok) throw new Error(`oauth ${res.status}: ${await res.text()}`);
  return (await res.json()).access_token;
}

const codes = Array.from({ length: count }, newCode);
if (!dry) {
  const tk = await token(credentials());
  for (const c of codes) {
    const fields = { uids: { arrayValue: {} }, createdAt: { integerValue: String(Date.now()) } };
    if (note) fields.note = { stringValue: note };
    // currentDocument.exists=false: nunca pisa un código existente.
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/codes/${c}?currentDocument.exists=false`;
    const res = await fetch(url, { method: 'PATCH', headers: { authorization: `Bearer ${tk}`, 'content-type': 'application/json' }, body: JSON.stringify({ fields }) });
    if (!res.ok) throw new Error(`No se pudo guardar ${pretty(c)}: ${res.status} ${await res.text()}`);
  }
}
console.log(codes.map(pretty).join('\n'));
if (dry) console.error('(--dry: no se guardó nada)');
