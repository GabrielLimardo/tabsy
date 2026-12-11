/**
 * Tests de firestore.rules contra el emulador de Firestore (no tocan ningún proyecto real).
 * Correr con: npm run test:rules   (levanta el emulador, corre esto y lo apaga).
 */
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, runTransaction, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;

const OWNER = 'uid-owner';
const BOB = 'uid-bob';
const EVE = 'uid-eve'; // no es miembro de nada

const group = (id: string, memberUids: string[]) => ({
  id,
  name: 'Casa',
  emoji: '🏠',
  currency: 'EUR',
  members: [{ id: 'm1', name: 'Owner' }, { id: 'm2', name: 'Bob' }],
  links: {},
  memberUids,
  createdAt: 1,
  updatedAt: 1,
});

const expense = (id: string, groupId: string, uid: string) => ({
  id,
  groupId,
  kind: 'expense',
  title: 'Super',
  category: '🛒',
  amount: 1000,
  date: '2026-12-01',
  payers: { m1: 1000 },
  splitMode: 'equal',
  split: { m1: 1, m2: 1 },
  createdBy: { uid, name: 'X' },
  createdAt: 5,
  updatedBy: { uid, name: 'X' },
  updatedAt: 5,
});

const db = (uid: string): Firestore => env.authenticatedContext(uid).firestore() as unknown as Firestore;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-tabsy',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const f = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(f, 'groups/shared'), group('shared', [OWNER, BOB]));
    await setDoc(doc(f, 'groups/shared/expenses/e1'), expense('e1', 'shared', BOB));
    await setDoc(doc(f, 'groups/shared/activity/a1'), { id: 'a1', groupId: 'shared', type: 'expense.created', actor: { uid: BOB, name: 'Bob' }, at: 5, title: 'Super' });
    await setDoc(doc(f, 'groups/solo'), group('solo', [OWNER]));
    await setDoc(doc(f, 'groups/solo/expenses/e2'), expense('e2', 'solo', OWNER));
    await setDoc(doc(f, 'groups/solo/activity/a2'), { id: 'a2', groupId: 'solo', type: 'group.created', actor: { uid: OWNER, name: 'O' }, at: 1, title: 'Solo' });
    await setDoc(doc(f, 'groups/shared/invites/CODE1'), { id: 'CODE1', groupId: 'shared', createdBy: OWNER, createdAt: 1, usedBy: [] });
  });
});

describe('grupos', () => {
  it('crear un grupo y su evento "creó el grupo" en el mismo batch', async () => {
    const f = db(EVE);
    const b = writeBatch(f);
    b.set(doc(f, 'groups/nuevo'), group('nuevo', [EVE]));
    b.set(doc(f, 'groups/nuevo/activity/ev'), { id: 'ev', groupId: 'nuevo', type: 'group.created', actor: { uid: EVE, name: 'Eve' }, at: 1, title: 'Nuevo' });
    await assertSucceeds(b.commit());
  });

  it('no se puede crear un grupo a nombre de otro', async () => {
    await assertFails(setDoc(doc(db(EVE), 'groups/x'), group('x', [BOB])));
  });

  it('quien no es miembro no lo lee', async () => {
    await assertFails(getDoc(doc(db(EVE), 'groups/shared')));
    await assertSucceeds(getDoc(doc(db(BOB), 'groups/shared')));
  });

  it('un miembro edita el nombre', async () => {
    await assertSucceeds(updateDoc(doc(db(BOB), 'groups/shared'), { name: 'Depto', updatedAt: 2 }));
  });

  it('un miembro no puede sacar a otro ni hacerse creador', async () => {
    await assertFails(updateDoc(doc(db(BOB), 'groups/shared'), { memberUids: [BOB] }));
    await assertFails(updateDoc(doc(db(BOB), 'groups/shared'), { memberUids: [BOB, OWNER] }));
    await assertFails(updateDoc(doc(db(BOB), 'groups/shared'), { memberUids: [OWNER, BOB, EVE] }));
  });

  it('un miembro puede salirse él mismo', async () => {
    await assertSucceeds(updateDoc(doc(db(BOB), 'groups/shared'), { memberUids: [OWNER], updatedAt: 3 }));
  });

  it('un grupo compartido no se borra; uno donde estás solo sí', async () => {
    await assertFails(deleteDoc(doc(db(OWNER), 'groups/shared')));
    await assertSucceeds(deleteDoc(doc(db(OWNER), 'groups/solo')));
  });
});

describe('invitaciones', () => {
  // Igual que FirebaseRepo.join: gasta el uso del link y se suma al grupo en la misma transacción.
  const join = (uid: string, code: string) => {
    const f = db(uid);
    return runTransaction(f, async (tx) => {
      const inv = doc(f, `groups/shared/invites/${code}`);
      const snap = await tx.get(inv);
      tx.update(inv, { usedBy: [...(snap.data()?.usedBy ?? []), uid] });
      tx.update(doc(f, 'groups/shared'), { memberUids: arrayUnion(uid), [`joinedVia.${uid}`]: code, updatedAt: 9 });
    });
  };

  it('con el link del grupo entra cualquiera, y más de uno', async () => {
    await assertSucceeds(join(EVE, 'CODE1'));
    await assertSucceeds(getDoc(doc(db(EVE), 'groups/shared')));
    await assertSucceeds(join('uid-otro', 'CODE1'));
    // El mismo uid no se puede anotar dos veces.
    await assertFails(join(EVE, 'CODE1'));
  });

  it('sin gastar un link no se puede entrar', async () => {
    await assertFails(updateDoc(doc(db(EVE), 'groups/shared'), { memberUids: arrayUnion(EVE), 'joinedVia.uid-eve': 'NOEXISTE', updatedAt: 9 }));
  });

  it('cualquier miembro puede hacer un link, firmado por él y sin usos previos', async () => {
    const inv = (by: string) => ({ id: 'C2', groupId: 'shared', createdBy: by, createdAt: 1, usedBy: [] });
    await assertSucceeds(setDoc(doc(db(BOB), 'groups/shared/invites/C2'), inv(BOB)));
    await assertSucceeds(setDoc(doc(db(OWNER), 'groups/shared/invites/C3'), { ...inv(OWNER), id: 'C3' }));
    // No vale firmar el link con el nombre de otro ni crearlo con gente ya anotada.
    await assertFails(setDoc(doc(db(BOB), 'groups/shared/invites/C4'), { ...inv(OWNER), id: 'C4' }));
    await assertFails(setDoc(doc(db(BOB), 'groups/shared/invites/C5'), { ...inv(BOB), id: 'C5', usedBy: [EVE] }));
    // Quien no es del grupo no puede crear links.
    await assertFails(setDoc(doc(db(EVE), 'groups/shared/invites/C6'), { ...inv(EVE), id: 'C6' }));
  });
});

describe('gastos', () => {
  it('un miembro carga un gasto firmado por él', async () => {
    await assertSucceeds(setDoc(doc(db(OWNER), 'groups/shared/expenses/n1'), expense('n1', 'shared', OWNER)));
  });

  it('no se puede cargar a nombre de otro ni en otro grupo', async () => {
    await assertFails(setDoc(doc(db(OWNER), 'groups/shared/expenses/n2'), expense('n2', 'shared', BOB)));
    await assertFails(setDoc(doc(db(OWNER), 'groups/shared/expenses/n3'), expense('n3', 'solo', OWNER)));
    await assertFails(setDoc(doc(db(EVE), 'groups/shared/expenses/n4'), expense('n4', 'shared', EVE)));
  });

  it('editar: el autor original no cambia y la edición va firmada', async () => {
    const ref = doc(db(OWNER), 'groups/shared/expenses/e1');
    await assertSucceeds(updateDoc(ref, { amount: 2000, updatedBy: { uid: OWNER, name: 'O' }, updatedAt: 6 }));
    await assertFails(updateDoc(ref, { amount: 3000, updatedBy: { uid: BOB, name: 'B' }, updatedAt: 7 }));
    await assertFails(updateDoc(ref, { createdBy: { uid: OWNER, name: 'O' }, updatedBy: { uid: OWNER, name: 'O' } }));
  });

  it('en un grupo compartido no se borra de verdad; en uno solo tuyo sí', async () => {
    await assertFails(deleteDoc(doc(db(OWNER), 'groups/shared/expenses/e1')));
    await assertSucceeds(deleteDoc(doc(db(OWNER), 'groups/solo/expenses/e2')));
  });
});

describe('historial', () => {
  it('no se edita ni se borra en un grupo compartido', async () => {
    await assertFails(updateDoc(doc(db(BOB), 'groups/shared/activity/a1'), { title: 'otra cosa' }));
    await assertFails(deleteDoc(doc(db(BOB), 'groups/shared/activity/a1')));
    await assertSucceeds(deleteDoc(doc(db(OWNER), 'groups/solo/activity/a2')));
  });

  it('cada evento va firmado por quien lo hace', async () => {
    const ev = (uid: string) => ({ id: 'n', groupId: 'shared', type: 'expense.created', actor: { uid, name: 'X' }, at: 9, title: 'T' });
    await assertFails(setDoc(doc(db(OWNER), 'groups/shared/activity/n'), ev(BOB)));
    await assertSucceeds(setDoc(doc(db(OWNER), 'groups/shared/activity/n'), ev(OWNER)));
  });

  it('un comentario de hasta 1000 caracteres, no más', async () => {
    const c = (id: string, comment: string) => ({ id, groupId: 'shared', type: 'expense.commented', expenseId: 'e1', actor: { uid: BOB, name: 'Bob' }, at: 9, title: 'Super', comment });
    await assertSucceeds(setDoc(doc(db(BOB), 'groups/shared/activity/c1'), c('c1', '¿Incluía la propina?')));
    await assertFails(setDoc(doc(db(BOB), 'groups/shared/activity/c2'), c('c2', 'x'.repeat(1001))));
    await assertFails(setDoc(doc(db(EVE), 'groups/shared/activity/c3'), { ...c('c3', 'hola'), actor: { uid: EVE, name: 'Eve' } }));
  });
});

describe('comprobantes', () => {
  const file = (uid: string, data = 'data:image/jpeg;base64,AAAA') => ({ id: 'f1', groupId: 'shared', name: 'ticket.jpg', type: 'image/jpeg', size: data.length, data, createdBy: uid, createdAt: 1 });

  it('un miembro sube y lee un comprobante; alguien de afuera no', async () => {
    await assertSucceeds(setDoc(doc(db(BOB), 'groups/shared/files/f1'), file(BOB)));
    await assertSucceeds(getDoc(doc(db(OWNER), 'groups/shared/files/f1')));
    await assertFails(getDoc(doc(db(EVE), 'groups/shared/files/f1')));
    await assertFails(setDoc(doc(db(EVE), 'groups/shared/files/f2'), { ...file(EVE), id: 'f2' }));
  });

  it('no se firma a nombre de otro, no se reescribe y no pasa del tope', async () => {
    await assertFails(setDoc(doc(db(BOB), 'groups/shared/files/f1'), file(OWNER)));
    await assertSucceeds(setDoc(doc(db(BOB), 'groups/shared/files/f1'), file(BOB)));
    await assertFails(setDoc(doc(db(BOB), 'groups/shared/files/f1'), file(BOB, 'data:x')));
    await assertFails(setDoc(doc(db(BOB), 'groups/shared/files/big'), { ...file(BOB, 'x'.repeat(800001)), id: 'big' }));
  });
});

describe('tokens de avisos', () => {
  it('cada uno escribe y lee solo su propio documento', async () => {
    const mine = doc(db(BOB), 'pushTokens', BOB);
    await assertSucceeds(setDoc(mine, { tokens: arrayUnion('t1'), lang: 'es', updatedAt: 1 }, { merge: true }));
    await assertSucceeds(getDoc(mine));
    await assertFails(getDoc(doc(db(EVE), 'pushTokens', BOB)));
    await assertFails(setDoc(doc(db(EVE), 'pushTokens', BOB), { tokens: ['robado'], lang: 'es', updatedAt: 1 }));
    await assertSucceeds(deleteDoc(mine));
  });

  it('no acepta campos extra ni más de 10 tokens', async () => {
    const mine = doc(db(BOB), 'pushTokens', BOB);
    await assertFails(setDoc(mine, { tokens: ['t'], lang: 'es', updatedAt: 1, name: 'Bob' }));
    await assertFails(setDoc(mine, { tokens: Array.from({ length: 11 }, (_, i) => `t${i}`), lang: 'es', updatedAt: 1 }));
  });

  it('acepta tokens web (solos o junto a los del APK) con el mismo tope', async () => {
    const mine = doc(db(BOB), 'pushTokens', BOB);
    await assertSucceeds(setDoc(mine, { webTokens: arrayUnion('w1'), lang: 'es', updatedAt: 1 }, { merge: true }));
    await assertSucceeds(setDoc(mine, { tokens: arrayUnion('t1'), lang: 'es', updatedAt: 2 }, { merge: true }));
    await assertSucceeds(setDoc(mine, { webTokens: arrayRemove('w1'), lang: 'es', updatedAt: 3 }, { merge: true }));
    await assertFails(setDoc(mine, { webTokens: Array.from({ length: 11 }, (_, i) => `w${i}`), lang: 'es', updatedAt: 1 }));
    await assertFails(setDoc(mine, { webTokens: 'no-es-lista', lang: 'es', updatedAt: 1 }));
    await assertFails(setDoc(doc(db(EVE), 'pushTokens', BOB), { webTokens: ['robado'], lang: 'es', updatedAt: 1 }));
  });
});

describe('informes de fallos', () => {
  const ok = { at: 1, kind: 'error', message: 'TypeError: x', stack: 'at f (index.js:1:2)', version: '1.3.0', platform: 'web' };

  it('quien tiene sesión puede crear un informe, pero nadie lo lee, edita ni borra', async () => {
    const col = (u: string) => doc(db(u), 'errorReports', `r-${u}`);
    await assertSucceeds(setDoc(col(BOB), ok));
    await assertFails(getDoc(col(BOB)));
    await assertFails(updateDoc(col(BOB), { message: 'otro' }));
    await assertFails(deleteDoc(col(BOB)));
  });

  it('rechaza campos extra, textos largos y sin sesión', async () => {
    await assertFails(setDoc(doc(db(BOB), 'errorReports', 'a'), { ...ok, uid: BOB }));
    await assertFails(setDoc(doc(db(BOB), 'errorReports', 'b'), { ...ok, message: 'x'.repeat(301) }));
    await assertFails(setDoc(doc(db(BOB), 'errorReports', 'c'), { ...ok, kind: 'otro' }));
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'errorReports', 'd'), ok));
  });
});

describe('borrar entre todos', () => {
  it('un miembro pone y saca su voto; el de afuera no toca nada', async () => {
    const g = doc(db(BOB), 'groups/shared');
    await assertSucceeds(updateDoc(g, { deleteVotes: [BOB], archived: true, updatedAt: 2 }));
    await assertSucceeds(updateDoc(g, { deleteVotes: [], archived: false, updatedAt: 3 }));
    await assertFails(updateDoc(doc(db(EVE), 'groups/shared'), { deleteVotes: [EVE], updatedAt: 2 }));
  });

  it('el voto arrastra a las cuentas del mismo nombre, pero no vale votar sin ponerse uno', async () => {
    const g = doc(db(BOB), 'groups/shared');
    // Bob suma su voto y el de la sesión vieja que ocupa su mismo nombre.
    await assertSucceeds(updateDoc(g, { deleteVotes: [BOB, OWNER], archived: true, updatedAt: 2 }));
    await assertSucceeds(updateDoc(g, { deleteVotes: [], archived: false, updatedAt: 3 }));
    // Pero no puede dejar votado a otro quedándose él afuera.
    await assertFails(updateDoc(g, { deleteVotes: [OWNER], updatedAt: 4 }));
    // Ni meter a alguien que no está en el grupo.
    await assertFails(updateDoc(g, { deleteVotes: [BOB, EVE], updatedAt: 4 }));
  });

  it('el grupo compartido se borra solo cuando están todos los votos', async () => {
    await assertFails(deleteDoc(doc(db(BOB), 'groups/shared')));
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore() as unknown as Firestore;
      await updateDoc(doc(f, 'groups/shared'), { deleteVotes: [BOB] });
    });
    await assertFails(deleteDoc(doc(db(BOB), 'groups/shared')));
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore() as unknown as Firestore;
      await updateDoc(doc(f, 'groups/shared'), { deleteVotes: [BOB, OWNER] });
    });
    await assertSucceeds(deleteDoc(doc(db(BOB), 'groups/shared/expenses/e1')));
    await assertSucceeds(deleteDoc(doc(db(BOB), 'groups/shared')));
  });
});

describe('topes de tamaño', () => {
  it('nombre de grupo y número de participantes', async () => {
    const many = Array.from({ length: 101 }, (_, i) => ({ id: `m${i}`, name: `P${i}` }));
    await assertFails(setDoc(doc(db(EVE), 'groups/big1'), { ...group('big1', [EVE]), name: 'x'.repeat(201) }));
    await assertFails(setDoc(doc(db(EVE), 'groups/big2'), { ...group('big2', [EVE]), members: many }));
    await assertSucceeds(setDoc(doc(db(EVE), 'groups/ok'), { ...group('ok', [EVE]), name: 'x'.repeat(200), members: many.slice(0, 100) }));
    await assertFails(updateDoc(doc(db(BOB), 'groups/shared'), { name: 'x'.repeat(201), updatedAt: 2 }));
    await assertFails(updateDoc(doc(db(BOB), 'groups/shared'), { members: many, updatedAt: 2 }));
  });

  it('título y nota de un gasto', async () => {
    await assertFails(setDoc(doc(db(OWNER), 'groups/shared/expenses/t1'), { ...expense('t1', 'shared', OWNER), title: 'x'.repeat(301) }));
    await assertFails(setDoc(doc(db(OWNER), 'groups/shared/expenses/t2'), { ...expense('t2', 'shared', OWNER), note: 'x'.repeat(2001) }));
    await assertSucceeds(setDoc(doc(db(OWNER), 'groups/shared/expenses/t3'), { ...expense('t3', 'shared', OWNER), title: 'x'.repeat(300), note: 'x'.repeat(2000) }));
    await assertFails(updateDoc(doc(db(OWNER), 'groups/shared/expenses/e1'), { note: 'x'.repeat(2001), updatedBy: { uid: OWNER, name: 'O' }, updatedAt: 6 }));
  });
});

describe('pasar la cuenta a otro móvil', () => {
  const tr = (id: string, uid: string, expiresAt: number) => ({ id, createdBy: uid, createdAt: Date.now(), expiresAt, name: 'Owner', seats: [{ groupId: 'shared', inviteId: 'CODE1', memberId: 'm1', groupName: 'Casa', emoji: '🏠' }] });

  it('solo se crea a nombre propio, con vencimiento corto', async () => {
    const soon = Date.now() + 30 * 60 * 1000;
    await assertSucceeds(setDoc(doc(db(OWNER), 'transfers/T1'), tr('T1', OWNER, soon)));
    await assertFails(setDoc(doc(db(EVE), 'transfers/T2'), tr('T2', OWNER, soon)));
    await assertFails(setDoc(doc(db(OWNER), 'transfers/T3'), tr('T3', OWNER, Date.now() + 2 * 3600 * 1000)));
    await assertFails(setDoc(doc(db(OWNER), 'transfers/T4'), tr('OTRO', OWNER, soon)));
  });

  it('con el código se lee mientras no venza; no se listan ni se editan; lo borra solo el dueño', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(f, 'transfers/OK'), tr('OK', OWNER, Date.now() + 600000));
      await setDoc(doc(f, 'transfers/OLD'), tr('OLD', OWNER, Date.now() - 1000));
    });
    await assertSucceeds(getDoc(doc(db(EVE), 'transfers/OK')));
    await assertFails(getDoc(doc(db(EVE), 'transfers/OLD')));
    await assertFails(updateDoc(doc(db(OWNER), 'transfers/OK'), { expiresAt: Date.now() + 9e9 }));
    await assertFails(deleteDoc(doc(db(EVE), 'transfers/OK')));
    await assertSucceeds(deleteDoc(doc(db(OWNER), 'transfers/OK')));
  });
});

describe('Tabsy+', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const f = ctx.firestore() as unknown as Firestore;
      await setDoc(doc(f, 'codes/GOODCODE'), { uids: [], createdAt: 1 });
      await setDoc(doc(f, 'codes/FULLCODE'), { uids: ['a', 'b', 'c'], createdAt: 1 });
    });
  });
  const redeem = (uid: string, code: string) => {
    const f = db(uid);
    return runTransaction(f, async (tx) => {
      const ref = doc(f, 'codes', code);
      await tx.get(ref);
      tx.update(ref, { uids: arrayUnion(uid) });
      tx.set(doc(f, 'entitlements', uid), { plus: true, code, since: 1 });
    });
  };

  it('nadie se da ventajas sin un código', async () => {
    await assertFails(setDoc(doc(db(EVE), 'entitlements', EVE), { plus: true, code: 'INVENTADO', since: 1 }));
    await assertFails(setDoc(doc(db(EVE), 'entitlements', EVE), { plus: true, code: 'GOODCODE', since: 1 }));
    await assertFails(setDoc(doc(db(EVE), 'codes/MIO'), { uids: [EVE], createdAt: 1 }));
  });

  it('canjear un código válido, una vez por instalación y hasta 3', async () => {
    await assertSucceeds(redeem(EVE, 'GOODCODE'));
    await assertSucceeds(getDoc(doc(db(EVE), 'entitlements', EVE)));
    await assertFails(getDoc(doc(db(BOB), 'entitlements', EVE)));
    await assertFails(redeem(BOB, 'FULLCODE'));
    await assertFails(updateDoc(doc(db(EVE), 'codes/GOODCODE'), { uids: [] }));
    await assertFails(deleteDoc(doc(db(EVE), 'entitlements', EVE)));
    await assertFails(getDocs(collection(db(EVE), 'codes')));
  });
});

describe('copia automática (Tabsy+)', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'codes/MYCODE'), { uids: [OWNER], createdAt: 1 });
    });
  });
  const b = (by: string) => ({ at: 1, by, name: 'Owner', seats: [], data: '{}' });

  it('solo la leen y la escriben las instalaciones del código', async () => {
    await assertSucceeds(setDoc(doc(db(OWNER), 'backups/MYCODE'), b(OWNER)));
    await assertSucceeds(getDoc(doc(db(OWNER), 'backups/MYCODE')));
    await assertFails(getDoc(doc(db(EVE), 'backups/MYCODE')));
    await assertFails(setDoc(doc(db(EVE), 'backups/MYCODE'), b(EVE)));
    await assertFails(setDoc(doc(db(OWNER), 'backups/MYCODE'), b(BOB)));
    await assertFails(setDoc(doc(db(OWNER), 'backups/MYCODE'), { ...b(OWNER), data: 'x'.repeat(900001) }));
    await assertFails(deleteDoc(doc(db(OWNER), 'backups/MYCODE')));
  });
});

describe('recordatorios (Tabsy+)', () => {
  const rem = (id: string, uid: string, groupId = 'shared') => ({ id, uid, groupId, at: Date.now() + 3600000, every: 'week', target: 'group', createdAt: 1 });
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, `entitlements/${BOB}`), { plus: true, code: 'X', since: 1 });
    });
  });

  const setForAll = (v: boolean) =>
    env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'config/app'), { plusForAll: v });
    });

  it('sin config/app (o con plusForAll), Tabsy+ es para todos', async () => {
    await assertSucceeds(setDoc(doc(db(OWNER), 'reminders/a1'), rem('a1', OWNER)));
    await setForAll(true);
    await assertSucceeds(setDoc(doc(db(OWNER), 'reminders/a2'), rem('a2', OWNER)));
    await assertSucceeds(getDoc(doc(db(EVE), 'config/app')));
    await assertFails(setDoc(doc(db(EVE), 'config/app'), { plusForAll: true }));
  });

  it('gracia: 30 días desde paidSince sigue siendo para todos', async () => {
    const { Timestamp } = await import('firebase/firestore');
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'config/app'), { plusForAll: false, paidSince: Timestamp.fromMillis(Date.now() - 10 * 86400000) });
    });
    await assertSucceeds(setDoc(doc(db(OWNER), 'reminders/g1'), rem('g1', OWNER)));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'config/app'), { plusForAll: false, paidSince: Timestamp.fromMillis(Date.now() - 31 * 86400000) });
    });
    await assertFails(setDoc(doc(db(OWNER), 'reminders/g2'), rem('g2', OWNER)));
  });

  it('solo con Tabsy+, a nombre propio y en un grupo donde estoy', async () => {
    await setForAll(false);
    await assertSucceeds(setDoc(doc(db(BOB), 'reminders/r1'), rem('r1', BOB)));
    await assertFails(setDoc(doc(db(OWNER), 'reminders/r2'), rem('r2', OWNER))); // sin Tabsy+
    await assertFails(setDoc(doc(db(BOB), 'reminders/r3'), rem('r3', OWNER)));
    await assertFails(setDoc(doc(db(BOB), 'reminders/r4'), rem('r4', BOB, 'solo'))); // no es miembro
    await assertFails(setDoc(doc(db(BOB), 'reminders/r5'), { ...rem('r5', BOB), every: 'daily' }));
  });

  it('cada uno ve y borra solo los suyos; nadie los edita', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore() as unknown as Firestore, 'reminders/r1'), rem('r1', BOB));
    });
    await assertSucceeds(getDoc(doc(db(BOB), 'reminders/r1')));
    await assertFails(getDoc(doc(db(OWNER), 'reminders/r1')));
    await assertFails(updateDoc(doc(db(BOB), 'reminders/r1'), { at: 1 }));
    await assertFails(deleteDoc(doc(db(OWNER), 'reminders/r1')));
    await assertSucceeds(deleteDoc(doc(db(BOB), 'reminders/r1')));
  });
});
