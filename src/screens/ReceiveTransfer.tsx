import { useEffect, useState } from 'react';
import { go } from '../app/router';
import { useSession, useStore } from '../app/store';
import { linkEvent } from '../data/ops';
import type { AccountTransfer } from '../domain/types';
import { t } from '../i18n/i18n';
import { Empty, Loading, TopBar, celebrate, toast } from '../ui/ui';

/** Móvil nuevo: entra a los grupos del traspaso y se sienta en el mismo nombre de cada uno. */
export function ReceiveTransfer({ code }: { code: string }) {
  const { repo } = useStore();
  const session = useSession();
  const [tr, setTr] = useState<AccountTransfer | null | undefined>(undefined);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let alive = true;
    void repo.getTransfer(code).then((x) => alive && setTr(x));
    return () => {
      alive = false;
    };
  }, [repo, code]);

  const receive = async (x: AccountTransfer) => {
    let ok = 0;
    for (const [i, seat] of x.seats.entries()) {
      setBusy(t('Pasando {i} de {n}…', { i: i + 1, n: x.seats.length }));
      try {
        await repo.join(seat.groupId, seat.inviteId, session.uid);
        const g = await repo.readGroup(seat.groupId);
        if (g && g.links[session.uid] !== seat.memberId && g.members.some((m) => m.id === seat.memberId)) {
          const r = linkEvent(g, { uid: session.uid, name: x.name }, seat.memberId);
          await repo.patchGroup(g.id, r.groupPatch, r.event);
        }
        ok++;
      } catch (e) {
        console.warn('transfer', seat.groupId, e);
      }
    }
    if (x.plusCode) await repo.redeemCode(x.plusCode, session.uid).catch((e) => console.warn('plus', e));
    if (x.name && x.name !== session.name) await repo.rename(x.name).catch(() => undefined);
    setBusy('');
    if (ok === x.seats.length) celebrate(t('¡Listo! Tus {n} grupos ya están en este móvil 🎉', { n: ok }));
    else toast(t('Se pasaron {ok} de {n} grupos. Para los demás, pide un link nuevo.', { ok, n: x.seats.length }));
    go('/', true);
  };

  if (tr === undefined) return <Loading />;
  return (
    <>
      <TopBar onBack="/" title={t('Pasar a este móvil')} />
      <main className="page">
        {!tr ? (
          <Empty icon="⌛" title={t('Este código no sirve')}>
            {t('Venció o ya no existe. En el móvil viejo: Perfil → Pasar a otro móvil, y crea uno nuevo.')}
          </Empty>
        ) : tr.createdBy === session.uid ? (
          <Empty icon="📲" title={t('Este es el móvil viejo')}>
            {t('Abre este link en el móvil nuevo.')}
          </Empty>
        ) : (
          <section className="card stack">
            <h3>{t('Tus grupos de {name}', { name: tr.name })}</h3>
            <ul className="plain-list">
              {tr.seats.map((s) => (
                <li key={s.groupId}>
                  {s.emoji} {s.groupName}
                </li>
              ))}
            </ul>
            <p className="muted small">{t('Entras a cada grupo con tu mismo nombre: ves los mismos gastos y saldos. El móvil viejo sigue funcionando hasta que cierres sesión allí.')}</p>
            {busy && <p className="small">{busy}</p>}
            <button className="btn primary wide" disabled={!!busy} onClick={() => void receive(tr)}>
              {t('Pasar mis grupos a este móvil')}
            </button>
          </section>
        )}
      </main>
    </>
  );
}
