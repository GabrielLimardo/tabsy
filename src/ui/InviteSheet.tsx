import { useRef, useState } from 'react';
import { inviteUrl } from '../app/router';
import { useSession, useStore } from '../app/store';
import { createInvite, isGroupOwner } from '../data/ops';
import { MAX_INVITE_USES, type Group, type Invite } from '../domain/types';
import { t } from '../i18n/i18n';
import { copyText, shareOrCopy, toast } from './ui';

/**
 * Hoja para invitar con un link. Cada link sirve para una persona (o para N celulares, si quien
 * creó el grupo lo elige); cuando se usa deja de andar, y mientras nadie lo use sigue funcionando.
 * El link se crea recién al compartir o copiar, para no dejar links sueltos.
 */
export function InviteSheet({ group, onClose, justCreated }: { group: Group; onClose: () => void; justCreated?: boolean }) {
  const { repo } = useStore();
  const session = useSession();
  const owner = isGroupOwner(group, session.uid);
  const [uses, setUses] = useState(1);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  // Un link por cantidad de usos elegida: compartir y copiar el mismo no gasta dos links.
  const made = useRef(new Map<number, Invite>());

  const link = async () => {
    let invite = made.current.get(uses);
    if (!invite) {
      invite = createInvite(group, session.uid, uses);
      await repo.createInvite(invite);
      made.current.set(uses, invite);
    }
    return inviteUrl(group.id, invite.id);
  };

  const run = async (send: (url: string) => Promise<void>) => {
    setBusy(true);
    try {
      await send(await link());
      setSent(true);
    } catch {
      toast(t('No se pudo crear el link'));
    } finally {
      setBusy(false);
    }
  };

  const share = () => run((url) => shareOrCopy(group.name, t('Sumate a "{name}" en Cuentas Claras', { name: group.name }), url));
  const copy = () => run((url) => copyText(url, t('Link de invitación copiado')));
  const another = () => {
    made.current.clear();
    setSent(false);
    toast(t('Listo: el próximo link es nuevo'));
  };

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <section className="sheet" role="dialog" aria-label={t('Invitar al grupo')}>
        <div className="sheet-grip" />
        <h3>
          {justCreated ? t('¡Grupo creado! Invitá a los demás') : t('Invitar al grupo')} {group.emoji}
        </h3>
        <p className="muted small">
          {uses === 1
            ? t('El link sirve para una sola persona: cuando alguien entra, deja de funcionar. Mientras nadie lo use, sigue andando.')
            : t('El link sirve para {n} celulares: cuando entren {n}, deja de funcionar. Mientras no se completen, sigue andando.', { n: uses })}
        </p>

        {owner && (
          <div className="uses">
            <div className="grow">
              <b>{t('Celulares por link')}</b>
              <p className="muted small">{t('Más de 1 si una persona (o una pareja que cuenta como una) usa varios celulares.')}</p>
            </div>
            <div className="stepper">
              <button className="icon-btn" aria-label={t('Menos')} disabled={uses <= 1} onClick={() => setUses(uses - 1)}>
                −
              </button>
              <span aria-live="polite">{uses}</span>
              <button className="icon-btn" aria-label={t('Más')} disabled={uses >= MAX_INVITE_USES} onClick={() => setUses(uses + 1)}>
                +
              </button>
            </div>
          </div>
        )}

        <button className="btn primary big wide" disabled={busy} onClick={share}>
          {t('Compartir link')}
        </button>
        <button className="btn ghost wide" disabled={busy} onClick={copy}>
          {t('Copiar link de invitación')}
        </button>
        {sent && (
          <div className="sheet-note">
            <p className="muted small">{t('¿Invitás a alguien más? Cada persona necesita su propio link.')}</p>
            <button className="link-btn" onClick={another}>
              + {t('Nuevo link para otra persona')}
            </button>
          </div>
        )}
        <button className="btn ghost wide" onClick={onClose}>
          {justCreated ? t('Ahora no') : t('Cerrar')}
        </button>
      </section>
    </>
  );
}
