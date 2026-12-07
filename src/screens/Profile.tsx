import { useState } from 'react';
import { isAndroid, useInstall } from '../app/install';
import { useSession, useStore } from '../app/store';
import { t } from '../i18n/i18n';
import { LangSelect } from '../ui/LangSelect';
import { BottomNav, TopBar, toast } from '../ui/ui';

export function Profile() {
  const { repo } = useStore();
  const session = useSession();
  const inst = useInstall();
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
        <section className="card">
          <h3>📲 {t('App para Android')}</h3>
          {inst.installed ? (
            <p className="muted small">{t('Ya la estás usando como app instalada. ✓')}</p>
          ) : inst.available ? (
            <>
              <p className="muted small">{t('Se instala como una app más: ícono en la pantalla de inicio, pantalla completa y sin barra del navegador.')}</p>
              <button className="btn primary wide" onClick={() => inst.install()}>
                {t('Instalar app')}
              </button>
            </>
          ) : (
            <p className="muted small">
              {isAndroid()
                ? t('En Chrome: menú ⋮ → “Instalar app” (o “Agregar a pantalla de inicio”). Si no aparece, la página tiene que abrirse con https.')
                : t('Abrí esta página en Chrome del móvil → menú ⋮ → “Instalar app”. En iPhone: Safari → Compartir → “Agregar a inicio”.')}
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
        <button className="btn danger wide" onClick={() => repo.signOut()}>
          {t('Cerrar sesión')}
        </button>
      </main>
      <BottomNav active="profile" />
    </>
  );
}
