import { useState } from 'react';
import { track } from '../app/analytics';
import { go } from '../app/router';
import { useSession, useStore } from '../app/store';
import { importedGroupPlan } from '../data/importGroup';
import type { ImportResult } from '../domain/importCsv';
import { formatMoney } from '../domain/money';
import { t } from '../i18n/i18n';
import { toast } from './ui';

/** Después de leer el archivo de Splitwise: nombre del grupo nuevo y quién eres tú. */
export function ImportSheet({ result, fileName, onClose }: { result: ImportResult; fileName: string; onClose: () => void }) {
  const { repo } = useStore();
  const session = useSession();
  const [name, setName] = useState(fileName.replace(/\.csv$/i, '').replace(/[_-]+/g, ' ').trim() || 'Splitwise');
  const [me, setMe] = useState(() => result.people.find((p) => p.toLowerCase() === session.name.toLowerCase()) ?? result.people[0]);
  const [busy, setBusy] = useState('');
  const total = result.expenses.filter((e) => e.kind === 'expense').reduce((a, e) => a + e.amount, 0);

  const run = async () => {
    setBusy(t('Importando…'));
    try {
      const plan = importedGroupPlan(result, { name: name.trim() || 'Splitwise', emoji: '📥', me }, { uid: session.uid, name: me });
      await repo.addGroup(plan.group, plan.event);
      for (const [i, w] of plan.writes.entries()) {
        setBusy(t('Importando {i} de {n}…', { i: i + 1, n: plan.writes.length }));
        await repo.commit(w);
      }
      track('import_done', { source: result.source, n: plan.writes.length });
      toast(t('Grupo importado: {n} movimientos', { n: plan.writes.length }));
      onClose();
      go(`/g/${plan.group.id}`);
    } catch (e) {
      console.warn(e);
      toast(t('No se pudo importar.'));
      setBusy('');
    }
  };

  return (
    <>
      <div className="sheet-backdrop" onClick={busy ? undefined : onClose} />
      <section className="sheet" role="dialog" aria-label={t('Importar desde Splitwise')}>
        <div className="sheet-grip" />
        <h3>📥 {t('Importar desde Splitwise')}</h3>
        <p className="muted small">
          {t('{n} movimientos · {total} en gastos · {people} personas', { n: result.expenses.length, total: formatMoney(total, result.currency), people: result.people.length })}
          {result.skipped > 0 && <> · {t('{n} filas no se pudieron leer (otra moneda o vacías)', { n: result.skipped })}</>}
        </p>
        <label className="field">
          <span>{t('Nombre del grupo')}</span>
          <input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>{t('¿Quién eres tú?')}</span>
          <select value={me} onChange={(e) => setMe(e.target.value)}>
            {result.people.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">{t('Se crea un grupo nuevo en Tabsy con los mismos saldos. Después invita a los demás con el link.')}</p>
        {busy && <p className="small">{busy}</p>}
        <button className="btn primary wide" disabled={!!busy || !result.expenses.length} onClick={() => void run()}>
          {t('Importar')}
        </button>
      </section>
    </>
  );
}
