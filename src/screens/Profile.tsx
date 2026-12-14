import { useRef, useState } from 'react';
import { track } from '../app/analytics';
import { getTheme, setTheme, type Theme } from '../app/theme';
import { backupFileName, makeBackup, parseBackup, restorePlan } from '../data/backup';
import { readExpensesOnce, useGroups } from '../app/store';
import { isNative, nativeShareFile } from '../app/native';
import { isAndroid, useInstall } from '../app/install';
import { OCR_SIZE_MB, installOcr, removeOcr, useOcr } from '../app/ocr';
import { PUSH_AVAILABLE, PUSH_NEEDS_INSTALL, disablePush, enablePush, usePushOn } from '../app/push';
import { ERROR_REPORTS_AVAILABLE, setReportsConsent, useReportsConsent } from '../app/errorReports';
import { ANALYTICS_AVAILABLE, setAnalyticsConsent, useAnalyticsConsent } from '../app/analytics';
import { useSession, useStore } from '../app/store';
import { t } from '../i18n/i18n';
import { LangSelect } from '../ui/LangSelect';
import { ImportSheet } from '../ui/ImportSheet';
import { PlusCard } from '../ui/PlusCard';
import { usePlus } from '../app/plus';
import { TransferSheet } from '../ui/TransferSheet';
import { planTransfer } from '../data/ops';
import type { AccountTransfer } from '../domain/types';
import { parseSplitwise, type ImportResult } from '../domain/importCsv';
import { APP_VERSION, CHANGELOG_URL, DONATE_URL, LICENSES_URL, LICENSE_URL, PRIVACY_URL, SOURCE_URL, TERMS_URL } from '../app/links';
import { BottomNav, TopBar, toast } from '../ui/ui';

export function Profile() {
  const { repo } = useStore();
  const session = useSession();
  const inst = useInstall();
  const ocr = useOcr();
  const groups = useGroups();
  const pushOn = usePushOn();
  const statsOn = useAnalyticsConsent();
  const reportsOn = useReportsConsent();
  const [theme, setThemeState] = useState<Theme>(getTheme);
  const [backupBusy, setBackupBusy] = useState('');
  const importInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);
  const { entitlement } = usePlus();
  const [transfer, setTransfer] = useState<AccountTransfer | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const startTransfer = async () => {
    if (!groups) return;
    setTransferBusy(true);
    try {
      const plan = planTransfer(groups, session.uid, session.name, Date.now(), entitlement?.code);
      if (!plan.transfer.seats.length) return toast(t('No tienes grupos para pasar.'));
      for (const inv of plan.invites) await repo.createInvite(inv);
      await repo.createTransfer(plan.transfer);
      setTransfer(plan.transfer);
    } catch (e) {
      console.warn(e);
      toast(t('No se pudo crear el código. Revisa la conexión.'));
    } finally {
      setTransferBusy(false);
    }
  };
  const [imported, setImported] = useState<{ result: ImportResult; fileName: string } | null>(null);
  const readSplitwise = async (file: File | undefined) => {
    if (!file) return;
    try {
      setImported({ result: parseSplitwise(await file.text()), fileName: file.name });
    } catch (e) {
      toast(t((e as Error).message));
    }
  };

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
                if (!(await enablePush(repo))) toast(t('Sin permiso para avisos. Actívalo en los ajustes del teléfono o del navegador.'));
              }}
            />
          </label>
        )}
        {PUSH_NEEDS_INSTALL && (
          <section className="card">
            <h3>🔔 {t('Avisos')}</h3>
            <p className="muted small">{t('En iPhone, los avisos solo funcionan con Tabsy añadida a inicio: Safari → Compartir → “Añadir a inicio”, y ábrela desde ahí.')}</p>
          </section>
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
        {ERROR_REPORTS_AVAILABLE && repo.mode === 'cloud' && (
          <label className="card check toggle-row">
            <span className="grow">
              <b>🐞 {t('Informes de fallos')}</b>
              <span className="muted small"> · {t('Si la app falla, manda el error técnico, sin nombres, títulos ni importes. Ayuda a arreglarlo.')}</span>
            </span>
            <input type="checkbox" checked={reportsOn} onChange={(e) => setReportsConsent(e.target.checked)} />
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
        <PlusCard />
        {repo.mode === 'cloud' && (
          <section className="card">
            <h3>📲 {t('Pasar a otro móvil')}</h3>
            <p className="muted small">{t('Crea un código QR y escanéalo con el móvil nuevo: entra a tus mismos grupos, con tu mismo nombre, sin volver a invitar a nadie.')}</p>
            <button className="btn primary wide" disabled={transferBusy || !groups?.length} onClick={() => void startTransfer()}>
              {transferBusy ? t('Preparando…') : t('Crear código')}
            </button>
          </section>
        )}
        {transfer && <TransferSheet transfer={transfer} onClose={() => setTransfer(null)} />}
        <section className="card">
          <h3>📥 {t('Importar desde Splitwise')}</h3>
          <p className="muted small">{t('En Splitwise: grupo → Configuración → Exportar como hoja de cálculo. Elige ese archivo .csv y se crea un grupo con los mismos saldos.')}</p>
          <button className="btn wide" onClick={() => csvInput.current?.click()}>
            {t('Elegir archivo CSV')}
          </button>
          <input ref={csvInput} type="file" accept=".csv,text/csv" hidden onChange={(e) => (void readSplitwise(e.target.files?.[0]), (e.target.value = ''))} />
        </section>
        {imported && <ImportSheet result={imported.result} fileName={imported.fileName} onClose={() => setImported(null)} />}
        {DONATE_URL && (
          <section className="card">
            <h3>☕ {t('Apoyar a Tabsy')}</h3>
            <p className="muted small">{t('Tabsy es gratis, sin anuncios y de código abierto. Si te sirve, puedes invitarnos un café.')}</p>
            <a className="btn primary wide" href={DONATE_URL} target="_blank" rel="noopener noreferrer">
              {t('Donar')}
            </a>
          </section>
        )}
        <section className="card about">
          <h3>ℹ️ {t('Acerca de Tabsy')}</h3>
          <p className="muted small">
            {t('Versión {v}', { v: APP_VERSION || '—' })} · {t('Código abierto (AGPL-3.0) · por Nimbo Labs')}
          </p>
          <div className="about-links small">
            <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">{t('Privacidad')}</a>
            <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">{t('Términos de uso')}</a>
            <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">{t('Código fuente')}</a>
            <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">{t('Licencia')}</a>
            <a href={LICENSES_URL} target="_blank" rel="noopener noreferrer">{t('Licencias de terceros')}</a>
            <a href={CHANGELOG_URL} target="_blank" rel="noopener noreferrer">{t('Novedades')}</a>
          </div>
        </section>
        {session.anonymous && (
          <section className="card">
            <h3>{t('Cuenta sin login')}</h3>
            <p className="muted small">
              {t('Tus grupos están atados a esta instalación. Para cambiar de móvil usa "Pasar a otro móvil". Si desinstalas la app, borras sus datos o cierras sesión antes, pierdes el acceso.')}
            </p>
          </section>
        )}
        <button
          className="btn danger wide"
          onClick={async () => {
            // Sin login, cerrar sesión pierde la cuenta para siempre: primero se ofrece guardar una copia.
            if (session.anonymous && groups?.length && confirm(t('Sin login no podrás volver a esta cuenta. ¿Exportar una copia de tus grupos antes de cerrar sesión?'))) {
              await exportBackup();
              return;
            }
            const msg = session.anonymous
              ? t('Al cerrar sesión pierdes esta cuenta para siempre: solo vuelves a tus grupos con un link nuevo o restaurando una copia. ¿Cerrar sesión igualmente?')
              : t('¿Cerrar sesión?');
            if (confirm(msg)) void repo.signOut();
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
