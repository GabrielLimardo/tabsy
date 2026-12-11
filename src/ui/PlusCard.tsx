import { useEffect, useState } from 'react';
import { track } from '../app/analytics';
import { usePlus } from '../app/plus';
import { useGroups, useSession, useStore } from '../app/store';
import { lastAutoBackup, restoreAutoBackup, runAutoBackup } from '../app/autoBackup';
import type { AutoBackup } from '../domain/types';
import { PERKS, PLUS_MAX_DEVICES, formatCode, normalizeCode } from '../domain/plus';
import { locale, t } from '../i18n/i18n';
import { celebrate, toast } from './ui';
import { ACCENTS, getAccent, setAccent, type Accent } from '../app/theme';
import { ALT_ICONS_AVAILABLE, pinAltIcon } from '../app/tabsyNative';
import { PlusBadge } from './PlusBadge';

const ACCENT_NAMES: Record<Accent, string> = { blue: 'Azul', green: 'Verde', purple: 'Violeta', coral: 'Coral', amber: 'Ámbar', pink: 'Rosa' };

/** Copia automática: cuándo fue la última, hacerla ahora y recuperarla en una instalación nueva. */
function AutoBackupBox({ code }: { code: string }) {
  const { repo } = useStore();
  const session = useSession();
  const groups = useGroups();
  const [remote, setRemote] = useState<AutoBackup | null | undefined>(undefined);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    let alive = true;
    void repo.getAutoBackup(code).then((b) => alive && setRemote(b));
    return () => {
      alive = false;
    };
  }, [repo, code, busy]);

  const now = async () => {
    if (!groups) return;
    setBusy(t('Guardando…'));
    const ok = await runAutoBackup(repo, session, groups, code, true);
    setBusy('');
    toast(ok ? t('Copia guardada') : t('No se pudo guardar la copia. Revisa la conexión.'));
  };

  const recover = async (b: AutoBackup) => {
    if (!confirm(t('¿Recuperar {n} grupos de la copia automática en esta instalación?', { n: b.seats.length }))) return;
    try {
      const r = await restoreAutoBackup(repo, session, b, (p) => setBusy(p.key === 'join' ? t('Entrando {i} de {n}…', p) : t('Restaurando {i} de {n}…', p)));
      celebrate(t('Recuperados: {a} grupos ({b} recreados desde la copia)', { a: r.joined + r.recreated, b: r.recreated }));
      if (r.lost) toast(t('{n} grupos no se pudieron recuperar.', { n: r.lost }));
    } catch (e) {
      toast(t((e as Error).message));
    } finally {
      setBusy('');
    }
  };

  const mine = new Set((groups ?? []).map((g) => g.id));
  const pending = remote && remote.by !== session.uid ? remote.seats.filter((s) => !mine.has(s.groupId)) : [];
  const last = remote?.at ?? lastAutoBackup()?.at;
  return (
    <div className="plus-extras">
      <span className="small muted">
        ☁️ {last ? t('Copia automática: {d}', { d: new Date(last).toLocaleString(locale()) }) : t('Copia automática: todavía ninguna')} <PlusBadge small />
      </span>
      {busy && <span className="small">{busy}</span>}
      <div className="row-btns">
        <button className="btn" disabled={!!busy || !groups?.length} onClick={() => void now()}>
          {t('Copiar ahora')}
        </button>
        {remote && pending.length > 0 && (
          <button className="btn primary" disabled={!!busy} onClick={() => void recover(remote)}>
            {t('Recuperar {n} grupos', { n: pending.length })}
          </button>
        )}
      </div>
      <p className="hint">{t('Si pierdes el móvil, instala Tabsy, canjea el mismo código y recupera tus grupos desde aquí.')}</p>
    </div>
  );
}

/** Lo que se puede personalizar con Tabsy+: color de la app e ícono alternativo. */
function PlusExtras() {
  const [accent, setAccentState] = useState<Accent>(getAccent);
  const pin = async (v: 'light' | 'night') => {
    if (await pinAltIcon(v)) toast(t('Listo: confirma en la pantalla de inicio. Luego puedes quitar el ícono viejo.'));
    else toast(t('Este teléfono no deja agregar accesos directos.'));
  };
  return (
    <div className="plus-extras">
      <span className="small muted">{t('Color de la app')} <PlusBadge small /></span>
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
          <span className="small muted">{t('Ícono alternativo en la pantalla de inicio')} <PlusBadge small /></span>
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
  const { plus, entitlement, forAll, buyUrl, graceUntil } = usePlus();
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
      {forAll && !entitlement && graceUntil ? (
        <p className="small">
          {t('🎁 Tabsy+ sigue gratis hasta el {d}. Después, las ventajas se mantienen con un código.', { d: new Date(graceUntil).toLocaleDateString(locale(), { dateStyle: 'long' }) })}
        </p>
      ) : forAll && !entitlement ? (
        <p className="muted small">{t('🎁 Por ahora Tabsy+ es gratis para todos. Las funciones marcadas con ⭐ Plus serán de Tabsy+ más adelante.')}</p>
      ) : plus ? (
        <p className="muted small">
          {t('Gracias por apoyar Tabsy. Tus ventajas están activas en esta instalación.')}
          {entitlement && <> {t('Código: {c}', { c: formatCode(entitlement.code) })}</>}
        </p>
      ) : (
        <p className="muted small">{t('Todo lo de Tabsy sigue gratis. Tabsy+ suma extras para quien quiera apoyar el proyecto:')}</p>
      )}
      {plus && <PlusExtras />}
      {plus && entitlement && repo.mode === 'cloud' && <AutoBackupBox code={entitlement.code} />}
      {plus && !entitlement && <p className="hint">{t('La copia automática se guarda bajo un código de Tabsy+: se activa cuando canjees uno.')}</p>}
      <ul className="perks">
        {PERKS.map((p) => (
          <li key={p}>{t(p)}</li>
        ))}
      </ul>
      {(!plus || (graceUntil && !entitlement)) && (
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
          {buyUrl && (
            <a className="btn wide" href={buyUrl} target="_blank" rel="noopener noreferrer">
              {t('Conseguir un código')}
            </a>
          )}
          <p className="hint">{t('Cada código sirve en {n} instalaciones (por ejemplo, la app y la web).', { n: PLUS_MAX_DEVICES })}</p>
        </>
      )}
    </section>
  );
}
