import { useEffect, useState } from 'react';
import { usePlus } from '../app/plus';
import { go } from '../app/router';
import { useSession, useStore } from '../app/store';
import { newId } from '../data/ops';
import { REMINDER_NOTE_MAX, type Group, type Reminder } from '../domain/types';
import { locale, t } from '../i18n/i18n';
import { toast } from './ui';
import { PlusBadge } from './PlusBadge';

const EVERY: [Reminder['every'], string][] = [
  ['once', 'Una vez'],
  ['week', 'Cada semana'],
  ['month', 'Cada mes'],
];

/** "2026-12-12T09:00" de mañana a las 9, en hora local (lo que pide <input type="datetime-local">). */
function tomorrowAtNine(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T09:00`;
}

/** Tabsy+: recordatorios programados para saldar (los manda el Worker de avisos). */
export function RemindersCard({ group }: { group: Group }) {
  const { repo } = useStore();
  const session = useSession();
  const { plus } = usePlus();
  const [list, setList] = useState<Reminder[]>([]);
  const [when, setWhen] = useState(tomorrowAtNine);
  const [every, setEvery] = useState<Reminder['every']>('week');
  const [target, setTarget] = useState<Reminder['target']>('group');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => (plus && repo.mode === 'cloud' ? repo.watchReminders(session.uid, group.id, setList) : undefined), [plus, repo, session.uid, group.id]);

  if (repo.mode !== 'cloud') return null;
  if (!plus)
    return (
      <button className="card plus-teaser" onClick={() => go('/profile')}>
        ⏰ <span className="grow">{t('Programa recordatorios para saldar, con Tabsy+')}</span> <PlusBadge />
      </button>
    );

  const add = async () => {
    const at = new Date(when).getTime();
    if (!Number.isFinite(at) || at <= Date.now()) return toast(t('Elige una fecha futura.'));
    setBusy(true);
    try {
      const r: Reminder = { id: newId(), uid: session.uid, groupId: group.id, at, every, target, createdAt: Date.now() };
      if (note.trim()) r.note = note.trim().slice(0, REMINDER_NOTE_MAX);
      await repo.saveReminder(r);
      setNote('');
      toast(t('Recordatorio programado'));
    } catch (e) {
      console.warn(e);
      toast(t('No se pudo programar. Revisa la conexión.'));
    } finally {
      setBusy(false);
    }
  };

  const everyName = (e: Reminder['every']) => t(EVERY.find((x) => x[0] === e)?.[1] ?? '');
  return (
    <details className="card reminders">
      <summary>
        ⏰ {t('Recordatorios programados')} {list.length > 0 && <span className="badge">{list.length}</span>} <PlusBadge small />
      </summary>
      {list.length > 0 && (
        <ul className="reminder-list">
          {list.map((r) => (
            <li key={r.id}>
              <span className="grow small">
                {new Date(r.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })} · {everyName(r.every)} · {r.target === 'me' ? t('Solo a mí') : t('A todo el grupo')}
                {r.note && <span className="muted"> · {r.note}</span>}
              </span>
              <button className="link-btn" onClick={() => void repo.deleteReminder(r.id)} aria-label={t('Quitar recordatorio')}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="reminder-form">
        <label className="field">
          <span>{t('Cuándo')}</span>
          <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </label>
        <div className="row-btns">
          <label className="field">
            <span>{t('Repetir')}</span>
            <select value={every} onChange={(e) => setEvery(e.target.value as Reminder['every'])}>
              {EVERY.map(([v, l]) => (
                <option key={v} value={v}>
                  {t(l)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{t('Avisar a')}</span>
            <select value={target} onChange={(e) => setTarget(e.target.value as Reminder['target'])}>
              <option value="group">{t('A todo el grupo')}</option>
              <option value="me">{t('Solo a mí')}</option>
            </select>
          </label>
        </div>
        <label className="field">
          <span>{t('Nota (opcional)')}</span>
          <input value={note} maxLength={REMINDER_NOTE_MAX} onChange={(e) => setNote(e.target.value)} placeholder={t('Ej.: pagar el alquiler')} />
        </label>
        <p className="hint">{t('Llega como aviso push a quien tenga los avisos activados.')}</p>
        <button className="btn primary wide" disabled={busy} onClick={() => void add()}>
          {t('Programar')}
        </button>
      </div>
    </details>
  );
}
