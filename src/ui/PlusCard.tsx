import { useState } from 'react';
import { track } from '../app/analytics';
import { PLUS_URL } from '../app/links';
import { usePlus } from '../app/plus';
import { useSession, useStore } from '../app/store';
import { PERKS, PLUS_MAX_DEVICES, formatCode, normalizeCode } from '../domain/plus';
import { t } from '../i18n/i18n';
import { celebrate, toast } from './ui';
import { ACCENTS, getAccent, setAccent, type Accent } from '../app/theme';
import { ALT_ICONS_AVAILABLE, pinAltIcon } from '../app/tabsyNative';

const ACCENT_NAMES: Record<Accent, string> = { blue: 'Azul', green: 'Verde', purple: 'Violeta', coral: 'Coral', amber: 'Ámbar', pink: 'Rosa' };

/** Lo que se puede personalizar con Tabsy+: color de la app e ícono alternativo. */
function PlusExtras() {
  const [accent, setAccentState] = useState<Accent>(getAccent);
  const pin = async (v: 'light' | 'night') => {
    if (await pinAltIcon(v)) toast(t('Listo: confirma en la pantalla de inicio. Luego puedes quitar el ícono viejo.'));
    else toast(t('Este teléfono no deja agregar accesos directos.'));
  };
  return (
    <div className="plus-extras">
      <span className="small muted">{t('Color de la app')}</span>
      <div className="swatches" role="radiogroup" aria-label={t('Color de la app')}>
        {(Object.keys(ACCENTS) as Accent[]).map((a) => (
          <button
            key={a}
            role="radio"
            aria-checked={accent === a}
            aria-label={t(ACCENT_NAMES[a])}
            title={t(ACCENT_NAMES[a])}
            className={`swatch ${accent === a ? 'on' : ''}`}
            style={{ background: ACCENTS[a][0] }}
            onClick={() => (setAccent(a), setAccentState(a), track('theme_changed', { accent: a }))}
          />
        ))}
      </div>
      {ALT_ICONS_AVAILABLE && (
        <>
          <span className="small muted">{t('Ícono alternativo en la pantalla de inicio')}</span>
          <div className="row-btns">
            <button className="btn wide" onClick={() => void pin('light')}>
              <span className="icon-prev" style={{ background: '#f5f6fa' }} aria-hidden="true" /> {t('Claro')}
            </button>
            <button className="btn wide" onClick={() => void pin('night')}>
              <span className="icon-prev" style={{ background: '#1e1336' }} aria-hidden="true" /> {t('Noche')}
            </button>
          </div>
        </>
      )}
      <p className="hint">{t('El widget de saldo se agrega desde la pantalla de inicio de Android: mantén pulsado → Widgets → Tabsy.')}</p>
    </div>
  );
}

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
      {plus && <PlusExtras />}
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
