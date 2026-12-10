import { useState } from 'react';
import { useSession, useStore } from '../app/store';
import { actorFor, commentExpense } from '../data/ops';
import { COMMENT_MAX, type Expense, type Group } from '../domain/types';
import { t } from '../i18n/i18n';
import { toast } from './ui';

/** Escribir un comentario en un gasto: queda en su historial y avisa al grupo. */
export function CommentBox({ group, expense }: { group: Group; expense: Expense }) {
  const { repo } = useStore();
  const session = useSession();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    const w = commentExpense(group, expense, text, actorFor(group, session.uid, session.name));
    if (!w) return;
    setBusy(true);
    try {
      await repo.commit(w);
      setText('');
    } catch (e) {
      console.warn(e);
      toast(t('No se pudo enviar el comentario.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="comment-box"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <textarea
        rows={1}
        maxLength={COMMENT_MAX}
        value={text}
        placeholder={t('Escribe un comentario…')}
        aria-label={t('Comentario')}
        onChange={(e) => setText(e.target.value)}
      />
      <button className="btn primary" type="submit" disabled={busy || !text.trim()}>
        {t('Enviar')}
      </button>
    </form>
  );
}
