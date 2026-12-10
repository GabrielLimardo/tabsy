import { useRef, useState } from 'react';
import { track } from '../app/analytics';
import { getTheme, setTheme, type Theme } from '../app/theme';
import { backupFileName, makeBackup, parseBackup, restorePlan } from '../data/backup';
import { readExpensesOnce, useGroups } from '../app/store';
import { isNative, nativeShareFile } from '../app/native';
import { isAndroid, useInstall } from '../app/install';
import { OCR_SIZE_MB, installOcr, removeOcr, useOcr } from '../app/ocr';
import { usePro } from '../app/monetization';
import { PUSH_AVAILABLE, disablePush, enablePush, usePushOn } from '../app/push';
import { ANALYTICS_AVAILABLE, setAnalyticsConsent, useAnalyticsConsent } from '../app/analytics';
import { go } from '../app/router';
import { useSession, useStore } from '../app/store';
import { t } from '../i18n/i18n';
import { LangSelect } from '../ui/LangSelect';
import { BottomNav, TopBar, toast } from '../ui/ui';

export function Profile() {
  const { repo } = useStore();
  const session = useSession();
  const inst = useInstall();
  const ocr = useOcr();
  const pro = usePro();
  const groups = useGroups();
  const pushOn = usePushOn();
  const statsOn = useAnalyticsConsent();
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const [backupBusy, setBackupBusy] = useState('');
  const [linking, setLinking] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);

  /** Copia de seguridad: todos los grupos y gastos en un JSON (para guardar o pasar a otro teléfono/cuenta). */
  const exportBackup = async () => {
    if (!groups) return;
    setBackupBusy(t('Preparando copia…'));
    try {
      const byGroup = Object.fromEntries(await Promise.all(groups.map(async (g) => [g.id, await readExpensesOnce(repo, g.id)] as const)));
      track('backup_exported', { groups: groups.length });
      const json = JSON.stringify(makeBackup(groups, byGroup, session.uid));
      const name = backupFileName();
      if (isNative()) await nativeShareFile(name, json, 'Tabsy');
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
    } catch (e) {
      console.warn(e);
      toast(t('No se pudo exportar.'));
    } finally {
      setBackupBusy('');
    }
  };

  const importBackup = async (file: File | undefined) => {
    if (!file) return;
    try {
      const b = parseBackup(await file.text());
      const n = b.groups.length;
      if (!confirm(t('¿Restaurar {n} grupos de la copia? Se crean como grupos nuevos en esta cuenta (a los demás hay que volver a invitarlos).', { n }))) return;
      const plan = restorePlan(b, { uid: session.uid, name: session.name });
      for (const [i, r] of plan.entries()) {
        setBackupBusy(t('Restaurando {i} de {n}…', { i: i + 1, n }));
        await repo.addGroup(r.group, r.event);
        for (const w of r.writes) await repo.commit(w);
      }
      track('backup_restored', { groups: n });
      toast(t('Copia restaurada: {n} grupos', { n }));
    } catch (e) {
      toast(t((e as Error).message));
    } finally {
      setBackupBusy('');
    }
  };
  const [name, setName] = useState(session.name);
  return (
    <>
      <TopBar title={t('Perfil')} />
      <main className="page form">
        <label className="field">
          <span>{t('Tu nombre')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button
          className="btn wide"
          disabled={!name.trim() || name === session.name}
          onClick={async () => {
            await repo.rename(name.trim());
            toast(t('Nombre actualizado'));
          }}
        >
          {t('Guardar nombre')}
        </button>
        {session.email && (
          <p className="muted">
            {t('Cuenta')}: {session.email}
          </p>
        )}
        <LangSelect />
        <label className="field theme-pick">
          <span>{t('Tema')}</span>
          <select
            value={theme}
            onChange={(e) => {
              const v = e.target.value as Theme;
              setTheme(v);
              track('theme_changed', { theme: v });
              setThemeState(v);
            }}
          >
            <option value="auto">{t('Automático (como el teléfono)')}</option>
            <option value="dark">{t('Oscuro')}</option>
            <option value="light">{t('Claro')}</option>
          </select>
        </label>
        <button className="card pro-row" onClick={() => go('/pro')}>
          <span className="pro-badge">✦ PRO</span>
          <span className="grow">
            <b>Tabsy Pro</b>
            <span className="muted small"> · {pro ? t('Activo ✓') : t('Sin publicidad')}</span>
          </span>
          <span className="muted">›</span>
        </button>
        <section className="card">
          <h3>📷 {t('Lector de tickets')}</h3>
          <p className="muted small">{t('Lee la foto del ticket en tu teléfono y separa los productos. Gratis y sin conexión: la foto no sale del dispositivo. Ocupa unos {mb} MB.', { mb: OCR_SIZE_MB })}</p>
          {ocr.status === 'ready' ? (
            <>
              <p className="small">{t('Instalado ✓ Aparece "Escanear ticket" al cargar un gasto.')}</p>
              <button
                className="btn danger wide"
                onClick={async () => {
                  if (!confirm(t('¿Eliminar el lector de tickets? Libera unos {mb} MB y lo puedes volver a descargar cuando quieras.', { mb: OCR_SIZE_MB }))) return;
                  await removeOcr();
                  toast(t('Lector eliminado'));
                }}
              >
                {t('Eliminar lector')}
              </button>
            </>
          ) : (
            <button
              className="btn primary wide"
              disabled={ocr.status !== 'absent'}
              onClick={() => installOcr().catch(() => toast(t('No se pudo descargar. Revisa la conexión y prueba de nuevo.')))}
            >
              {ocr.status === 'downloading' ? t('Descargando… {pct} %', { pct: Math.round(ocr.progress * 100) }) : t('Descargar ({mb} MB)', { mb: OCR_SIZE_MB })}
            </button>
          )}
        </section>
        <section className="card">
          <h3>📲 {t('App para Android')}</h3>
          {inst.installed ? (
            <p className="muted small">{t('Ya la estás usando como app instalada. ✓')}</p>
          ) : inst.available ? (
            <>
              <p className="muted small">{t('Se instala como una app más: icono en la pantalla de inicio, pantalla completa y sin barra del navegador.')}</p>
              <button className="btn primary wide" onClick={() => inst.install()}>
                {t('Instalar app')}
              </button>
            </>
          ) : (
            <p className="muted small">
              {isAndroid()
                ? t('En Chrome: menú ⋮ → “Instalar app” (o “Añadir a pantalla de inicio”). Si no aparece, la página tiene que abrirse con https.')
                : t('Abre esta página en Chrome del móvil → menú ⋮ → “Instalar app”. En iPhone: Safari → Compartir → “Añadir a inicio”.')}
            </p>
          )}
        </section>
        <section className="card">
          <h3>{repo.mode === 'cloud' ? t('Sincronizado en la nube') : t('Modo local')}</h3>
          <p className="muted small">
            {repo.mode === 'cloud'
              ? t('Tus grupos se sincronizan entre el móvil y el navegador, y funcionan sin conexión.')
              : t('Los datos están solo en este navegador. Para usarlo desde varios dispositivos hay que configurar Firebase (ver README).')}
          </p>
        </section>
        {PUSH_AVAILABLE && (
          <label className="card check toggle-row">
            <span className="grow">
              <b>🔔 {t('Avisos')}</b>
              <span className="muted small"> · {t('Cuando alguien carga, edita o borra un gasto en tus grupos.')}</span>
            </span>
            <input
              type="checkbox"
              checked={pushOn}
              onChange={async (e) => {
                if (!e.target.checked) return void disablePush(repo);
                if (!(await enablePush(repo))) toast(t('Sin permiso para avisos. Activalo en los ajustes del teléfono.'));
              }}
            />
          </label>
        )}
        {ANALYTICS_AVAILABLE && (
          <label className="card check toggle-row">
            <span className="grow">
              <b>📊 {t('Estadísticas de uso anónimas')}</b>
              <span className="muted small"> · {t('Qué funciones se usan, sin nombres, títulos ni importes. Ayuda a mejorar Tabsy.')}</span>
            </span>
            <input type="checkbox" checked={statsOn} onChange={(e) => setAnalyticsConsent(e.target.checked)} />
          </label>
        )}
        <section className="card">
          <h3>💾 {t('Copia de seguridad')}</h3>
          <p className="muted small">{t('Guarda todos tus grupos y gastos en un archivo. Sirve para no perder nada o pasarlos a otro teléfono o cuenta. Las fotos de comprobantes no van.')}</p>
          {backupBusy && <p className="small">{backupBusy}</p>}
          <div className="row-btns">
            <button className="btn wide" disabled={!!backupBusy || !groups?.length} onClick={exportBackup}>
              {t('Exportar')}
            </button>
            <button className="btn ghost wide" disabled={!!backupBusy} onClick={() => importInput.current?.click()}>
              {t('Restaurar')}
            </button>
          </div>
          <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={(e) => (void importBackup(e.target.files?.[0]), (e.target.value = ''))} />
        </section>
        {session.anonymous && (
          <section className="card">
            <h3>{t('Cuenta sin login')}</h3>
            <p className="muted small">
              {t('Tus grupos están atados a este dispositivo. Si cambias de móvil, pide a tu grupo un link nuevo y elige tu nombre otra vez.')}
            </p>
            {repo.canUseGoogle && (
              <button
                className="btn wide"
                disabled={linking}
                onClick={async () => {
                  setLinking(true);
                  try {
                    await repo.linkGoogle();
                    toast(t('Cuenta vinculada con Google'));
                  } catch (e) {
                    toast(t((e as Error).message));
                  } finally {
                    setLinking(false);
                  }
                }}
              >
                {t('Vincular con Google')}
              </button>
            )}
          </section>
        )}
        <button
          className="btn danger wide"
          onClick={() => {
            if (!session.anonymous || confirm(t('Sin login, al cerrar sesión no podrás volver a esta cuenta. Para volver a tus grupos necesitarás un link nuevo. ¿Cerrar sesión?')))
              void repo.signOut();
          }}
        >
          {t('Cerrar sesión')}
        </button>
        <button
          className="btn ghost wide"
          onClick={async () => {
            if (!confirm(t('¿Borrar tu cuenta? Sales de todos tus grupos y se borran los grupos donde estás solo. Los gastos que cargaste en grupos compartidos quedan para los demás. No se puede deshacer.')))
              return;
            try {
              await repo.deleteAccount();
              toast(t('Cuenta borrada'));
            } catch (e) {
              toast(t((e as Error).message));
            }
          }}
        >
          {t('Borrar mi cuenta')}
        </button>
      </main>
      <BottomNav active="profile" />
    </>
  );
}
