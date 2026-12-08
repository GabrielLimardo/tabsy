import { useRef, useState } from 'react';
import { inviteUrl } from '../app/router';
import { useSession, useStore } from '../app/store';
import { createInvite } from '../data/ops';
import type { Group } from '../domain/types';
import { t } from '../i18n/i18n';
import { copyText, shareOrCopy, toast } from './ui';

/**
 * Invitar: un solo link por grupo. Quien lo abra entra y elige de la lista quién es.
 * No hay PIN ni usos contados: el link es el código y se puede pasar a todos.
 */
export function InviteSheet({ group, onClose, justCreated }: { group: Group; onClose: () => void; justCreated?: boolean }) {
  const { repo } = useStore();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const made = useRef<string | null>(null);

  /** El link se crea la primera vez que se pide y después se reusa. */
  const getLink = async () => {
    if (!made.current) {
      const invite = createInvite(group, session.uid);
      await repo.createInvite(invite);
      made.current = inviteUrl(group.id, invite.id);
    }
    return made.current;
  };

  const run = async (send: (url: string) => Promise<void>) => {
    setBusy(true);
    try {
      await send(await getLink());
    } catch {
      toast(t('No se pudo crear el link'));
    } finally {
      setBusy(false);
    }
  };

  const share = () => void run((url) => shareOrCopy(group.name, t('Sumate a "{name}" en Tabsy', { name: group.name }), url));
  const copy = () => void run((url) => copyText(url, t('Link copiado')));

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <section className="sheet" role="dialog" aria-label={t('Invitar')}>
        <div className="sheet-grip" />
        <h3>{justCreated ? t('¡Grupo creado!') : t('Invitar')} {group.emoji}</h3>
        <p className="muted small">{t('Pasá este link a quien quieras. Cada uno entra y elige quién es de la lista.')}</p>

        <button className="btn primary big wide" disabled={busy} onClick={share}>
          {t('Compartir link')}
        </button>
        <button className="btn ghost wide" disabled={busy} onClick={copy}>
          {t('Copiar link')}
        </button>

        <button className="btn ghost wide" onClick={onClose}>
          {justCreated ? t('Ahora no') : t('Listo')}
        </button>
      </section>
    </>
  );
}
