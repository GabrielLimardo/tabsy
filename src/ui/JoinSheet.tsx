import { useState } from 'react';
import { go, parseInvite } from '../app/router';
import { t } from '../i18n/i18n';

/**
 * Plan B cuando el link de invitación no abre la app (por ejemplo, el ícono de la pantalla de inicio
 * del iPhone: iOS abre los links siempre en Safari). Se pega el link entero.
 */
export function JoinSheet({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const canPaste = typeof navigator !== 'undefined' && !!navigator.clipboard?.readText;

  const join = (value = text) => {
    const inv = parseInvite(value);
    if (!inv) return setError(t('No reconozco ese link. Copiá el link de invitación entero.'));
    onClose();
    go(`/join/${inv.groupId}/${inv.code}`);
  };

  const paste = async () => {
    try {
      const v = await navigator.clipboard.readText();
      setText(v);
      setError('');
      if (parseInvite(v)) join(v);
    } catch {
      setError(t('No pude leer lo copiado. Mantené apretado el campo y elegí "Pegar".'));
    }
  };

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <section className="sheet" role="dialog" aria-label={t('Unirme a un grupo')}>
        <div className="sheet-grip" />
        <h3>🔗 {t('Unirme a un grupo')}</h3>
        <p className="muted small">{t('Pegá el link de invitación que te pasaron.')}</p>
        <input
          value={text}
          autoFocus
          placeholder="https://…/#/join/…"
          aria-label={t('Link de invitación')}
          onChange={(e) => {
            setText(e.target.value);
            setError('');
          }}
          onKeyDown={(e) => e.key === 'Enter' && join()}
        />
        {error && <p className="error small">{error}</p>}
        <div className="row-btns">
          {canPaste && (
            <button className="btn ghost wide" onClick={() => void paste()}>
              📋 {t('Pegar')}
            </button>
          )}
          <button className="btn primary wide" disabled={!text.trim()} onClick={() => join()}>
            {t('Continuar')}
          </button>
        </div>
        <button className="btn ghost wide" onClick={onClose}>
          {t('Cancelar')}
        </button>
      </section>
    </>
  );
}
