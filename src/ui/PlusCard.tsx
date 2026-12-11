import { useState } from 'react';
import { track } from '../app/analytics';
import { PLUS_URL } from '../app/links';
import { usePlus } from '../app/plus';
import { useSession, useStore } from '../app/store';
import { PERKS, PLUS_MAX_DEVICES, formatCode, normalizeCode } from '../domain/plus';
import { t } from '../i18n/i18n';
import { celebrate, toast } from './ui';

/** Tarjeta de Tabsy+ en el Perfil: qué trae, canjear el código y estado. */
export function PlusCard() {
  const { repo } = useStore();
  const session = useSession();
  const { plus, entitlement } = usePlus();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const redeem = async () => {
    const c = normalizeCode(code);
    if (!c) return toast(t('El código tiene la forma TABSY-XXXX-XXXX-XXXX-XXXX.'));
    setBusy(true);
    try {
      await repo.redeemCode(c, session.uid);
      track('plus_redeemed');
      setCode('');
      celebrate(t('¡Gracias por apoyar Tabsy! Ya tienes Tabsy+ ⭐'));
    } catch (e) {
      toast(t((e as Error).message, { n: PLUS_MAX_DEVICES }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`card plus-card ${plus ? 'on' : ''}`}>
      <h3>
        ⭐ Tabsy+ {plus && <span className="badge">{t('activo')}</span>}
      </h3>
      {plus ? (
        <p className="muted small">
          {t('Gracias por apoyar Tabsy. Tus ventajas están activas en esta instalación.')}
          {entitlement && <> {t('Código: {c}', { c: formatCode(entitlement.code) })}</>}
        </p>
      ) : (
        <p className="muted small">{t('Todo lo de Tabsy sigue gratis. Tabsy+ suma extras para quien quiera apoyar el proyecto:')}</p>
      )}
      <ul className="perks">
        {PERKS.map((p) => (
          <li key={p}>{t(p)}</li>
        ))}
      </ul>
      {!plus && (
        <>
          {repo.mode === 'cloud' ? (
            <div className="redeem">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="TABSY-XXXX-XXXX-XXXX-XXXX"
                aria-label={t('Código de Tabsy+')}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
              />
              <button className="btn primary" disabled={busy || !code.trim()} onClick={() => void redeem()}>
                {busy ? '…' : t('Canjear')}
              </button>
            </div>
          ) : (
            <p className="hint">{t('Tabsy+ necesita la sincronización en la nube.')}</p>
          )}
          {PLUS_URL && (
            <a className="btn wide" href={PLUS_URL} target="_blank" rel="noopener noreferrer">
              {t('Conseguir un código')}
            </a>
          )}
          <p className="hint">{t('Cada código sirve en {n} instalaciones (por ejemplo, la app y la web).', { n: PLUS_MAX_DEVICES })}</p>
        </>
      )}
    </section>
  );
}
