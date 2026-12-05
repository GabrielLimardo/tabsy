import { useState } from 'react';
import { useStore } from '../app/store';

export function Welcome() {
  const { repo } = useStore();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const cloud = repo.mode === 'cloud';

  const start = async () => {
    setError('');
    try {
      await repo.signIn(name);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <main className="welcome">
      <img src="/icon.svg" alt="" width={84} height={84} />
      <h1>Cuentas Claras</h1>
      <p className="lead">Gastos compartidos sin discusiones. Desde el móvil o el navegador, y siempre sabés quién cambió qué.</p>
      <ul className="features">
        <li>⟳ Historial de cada cambio: quién, cuándo y qué</li>
        <li>◎ Tu saldo en cada grupo de un vistazo</li>
        <li>⇄ Liquidación con el mínimo de pagos</li>
      </ul>
      {cloud ? (
        <button className="btn primary big" onClick={start}>
          Entrar con Google
        </button>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) start();
          }}
        >
          <label className="field">
            <span>¿Cómo te llamás?</span>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" />
          </label>
          <button className="btn primary big" disabled={!name.trim()}>
            Empezar
          </button>
          <p className="hint">Modo local: los datos quedan solo en este navegador. Configurá Firebase para sincronizar entre dispositivos.</p>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  );
}
