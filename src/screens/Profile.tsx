import { useState } from 'react';
import { useSession, useStore } from '../app/store';
import { BottomNav, TopBar, toast } from '../ui/ui';

export function Profile() {
  const { repo } = useStore();
  const session = useSession();
  const [name, setName] = useState(session.name);
  return (
    <>
      <TopBar title="Perfil" />
      <main className="page form">
        <label className="field">
          <span>Tu nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button
          className="btn wide"
          disabled={!name.trim() || name === session.name}
          onClick={async () => {
            await repo.rename(name.trim());
            toast('Nombre actualizado');
          }}
        >
          Guardar nombre
        </button>
        {session.email && <p className="muted">Cuenta: {session.email}</p>}
        <section className="card">
          <h3>{repo.mode === 'cloud' ? 'Sincronizado en la nube' : 'Modo local'}</h3>
          <p className="muted small">
            {repo.mode === 'cloud'
              ? 'Tus grupos se sincronizan entre el móvil y el navegador, y funcionan sin conexión.'
              : 'Los datos están solo en este navegador. Para usarlo desde varios dispositivos hay que configurar Firebase (ver README).'}
          </p>
        </section>
        <section className="card">
          <h3>Instalar en el móvil</h3>
          <p className="muted small">Abrí esta página en Chrome del móvil → menú ⋮ → “Agregar a pantalla de inicio”. Queda como una app más.</p>
        </section>
        <button className="btn danger wide" onClick={() => repo.signOut()}>
          Cerrar sesión
        </button>
      </main>
      <BottomNav active="profile" />
    </>
  );
}
