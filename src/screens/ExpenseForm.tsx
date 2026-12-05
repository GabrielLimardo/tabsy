import { useMemo, useState } from 'react';
import { actorFor, createExpense, updateExpense, type ExpenseDraft } from '../data/ops';
import { back, go } from '../app/router';
import { useExpenses, useGroup, useSession, useStore } from '../app/store';
import { shareOf, validateExpense } from '../domain/balances';
import { formatMoney, parseAmount } from '../domain/money';
import { suggestTitles, todayIso } from '../domain/text';
import type { Expense, ExpenseKind, Group, SplitMode } from '../domain/types';
import { Loading, Segmented, TopBar, toast } from '../ui/ui';

const CATEGORIES = ['🧾', '🛒', '🍽️', '🍻', '🏠', '💡', '🚕', '✈️', '🏨', '🎟️', '🎵', '🎁', '⛽', '💊', '📱', '💶'];

const centsToText = (c: number) => (c / 100).toFixed(2).replace('.', ',');

export function ExpenseForm({ groupId, expenseId, duplicateOf }: { groupId: string; expenseId?: string; duplicateOf?: string }) {
  const group = useGroup(groupId);
  const expenses = useExpenses(groupId);
  if (!group || !expenses) return <Loading />;
  const editing = expenseId ? expenses.find((e) => e.id === expenseId) : undefined;
  const template = editing ?? (duplicateOf ? expenses.find((e) => e.id === duplicateOf) : undefined);
  if (expenseId && !editing) return <Loading />;
  return <Form key={expenseId ?? duplicateOf ?? 'new'} group={group} expenses={expenses} editing={editing} template={template} />;
}

function Form({ group, expenses, editing, template }: { group: Group; expenses: Expense[]; editing?: Expense; template?: Expense }) {
  const { repo } = useStore();
  const session = useSession();
  const me = group.links[session.uid] ?? group.members[0]?.id;
  const ids = group.members.map((m) => m.id);

  const [kind, setKind] = useState<ExpenseKind>(template?.kind ?? 'expense');
  const [title, setTitle] = useState(template?.title ?? '');
  const [category, setCategory] = useState(template?.category ?? '🧾');
  const [amountText, setAmountText] = useState(template ? centsToText(template.amount) : '');
  const [multiPayer, setMultiPayer] = useState(template ? Object.keys(template.payers).length > 1 : false);
  const [payer, setPayer] = useState(template ? Object.keys(template.payers)[0] : me);
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>(
    template ? Object.fromEntries(Object.entries(template.payers).map(([k, v]) => [k, centsToText(v)])) : {},
  );
  // Si se duplica, la fecha es hoy; si se edita, la original.
  const [date, setDate] = useState(editing?.date ?? todayIso());
  const [splitMode, setSplitMode] = useState<SplitMode>(template?.splitMode ?? 'equal');
  // Todos incluidos por defecto (en Tricount aparecían desmarcados).
  const [included, setIncluded] = useState<Record<string, boolean>>(
    Object.fromEntries(ids.map((id) => [id, template ? (template.split[id] ?? 0) > 0 : true])),
  );
  const [weights, setWeights] = useState<Record<string, string>>(() => {
    if (!template) return {};
    const t = template;
    return Object.fromEntries(
      Object.entries(t.split).map(([k, v]) => [k, t.splitMode === 'amounts' ? centsToText(v) : t.splitMode === 'percent' ? String(v / 100).replace('.', ',') : String(v)]),
    );
  });
  const [recipient, setRecipient] = useState(template?.kind === 'transfer' ? Object.keys(template.split)[0] : ids.find((i) => i !== me) ?? '');
  const [note, setNote] = useState(template?.note ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const [showTitleSugg, setShowTitleSugg] = useState(false);
  const [saving, setSaving] = useState(false);

  const amount = parseAmount(amountText) ?? 0;
  const suggestions = useMemo(() => suggestTitles(expenses, title), [expenses, title]);

  const draft: ExpenseDraft = useMemo(() => {
    const payers: Record<string, number> = multiPayer
      ? Object.fromEntries(Object.entries(payerAmounts).map(([k, v]) => [k, parseAmount(v) ?? 0]).filter(([, v]) => (v as number) > 0))
      : payer
        ? { [payer]: amount }
        : {};
    let split: Record<string, number> = {};
    let mode = splitMode;
    if (kind === 'transfer') {
      mode = 'amounts';
      split = recipient ? { [recipient]: amount } : {};
    } else {
      for (const id of ids) {
        if (!included[id]) continue;
        const w = weights[id] ?? '';
        if (splitMode === 'equal') split[id] = 1;
        else if (splitMode === 'shares') split[id] = Number(w.replace(',', '.')) || 0;
        else if (splitMode === 'amounts') split[id] = parseAmount(w) ?? 0;
        else split[id] = Math.round((Number(w.replace(',', '.')) || 0) * 100);
      }
    }
    return { kind, title: title.trim(), category, amount, date, payers, splitMode: mode, split, note: note.trim() || undefined };
  }, [kind, title, category, amount, date, multiPayer, payer, payerAmounts, splitMode, included, weights, recipient, note, ids]);

  const preview = draft.amount > 0 ? shareOf(draft) : {};

  const save = async () => {
    const errs = validateExpense(draft);
    setErrors(errs);
    if (errs.length) return;
    setSaving(true);
    try {
      const actor = actorFor(group, session.uid, session.name);
      if (editing) {
        const w = updateExpense(group, editing, draft, actor);
        if (w) await repo.commit(w);
        toast(w ? 'Cambios guardados' : 'No había cambios');
        back(`/g/${group.id}`);
      } else {
        const w = createExpense(group, draft, actor);
        await repo.commit(w);
        toast('Gasto agregado');
        go(`/g/${group.id}`, true);
      }
    } catch (e) {
      setErrors([(e as Error).message]);
    } finally {
      setSaving(false);
    }
  };

  const remainder = (() => {
    if (kind === 'transfer') return null;
    if (splitMode === 'amounts') {
      const sum = Object.values(draft.split).reduce((a, b) => a + b, 0);
      return amount - sum ? `Faltan asignar ${formatMoney(amount - sum, group.currency)}` : null;
    }
    if (splitMode === 'percent') {
      const sum = Object.values(draft.split).reduce((a, b) => a + b, 0);
      return sum !== 10000 ? `Suman ${(sum / 100).toLocaleString('es-ES')} % de 100 %` : null;
    }
    return null;
  })();
  const paidSum = Object.values(draft.payers).reduce((a, b) => a + b, 0);

  return (
    <>
      <TopBar onBack={true} title={editing ? 'Editar gasto' : 'Nuevo gasto'} />
      <main className="page form">
        <Segmented<ExpenseKind>
          value={kind}
          onChange={setKind}
          options={[
            ['expense', 'Gasto'],
            ['income', 'Ingreso'],
            ['transfer', 'Transferencia'],
          ]}
        />

        <div className="row">
          <details className="cat-picker">
            <summary aria-label="Categoría">{category}</summary>
            <div className="cat-grid">
              {CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={c === category ? 'on' : ''}
                  onClick={(e) => {
                    setCategory(c);
                    (e.currentTarget.closest('details') as HTMLDetailsElement).open = false;
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
          </details>
          <label className="field grow">
            <span>Título</span>
            <input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setShowTitleSugg(true);
              }}
              onBlur={() => setTimeout(() => setShowTitleSugg(false), 150)}
              placeholder={kind === 'transfer' ? 'Ej.: Bizum alquiler' : 'Ej.: Súper, cena, nafta…'}
              autoFocus={!editing}
            />
            {showTitleSugg && suggestions.length > 0 && (
              <div className="suggest">
                {suggestions.map((s) => (
                  <button
                    type="button"
                    key={s.title}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setTitle(s.title);
                      setCategory(s.category);
                      setShowTitleSugg(false);
                    }}
                  >
                    {s.category} {s.title} <span className="muted small">×{s.count}</span>
                  </button>
                ))}
              </div>
            )}
          </label>
        </div>

        <label className="field">
          <span>Importe ({group.currency})</span>
          <input className="amount-input" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="0,00" />
        </label>

        <div className="row">
          {!multiPayer ? (
            <label className="field grow">
              <span>{kind === 'income' ? 'Lo recibió' : kind === 'transfer' ? 'De' : 'Pagó'}</span>
              <select value={payer} onChange={(e) => setPayer(e.target.value)}>
                {group.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.id === group.links[session.uid] ? ' (yo)' : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {kind === 'transfer' ? (
            <label className="field grow">
              <span>Para</span>
              <select value={recipient} onChange={(e) => setRecipient(e.target.value)}>
                {group.members
                  .filter((m) => m.id !== payer)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            <label className="field">
              <span>Fecha</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          )}
        </div>

        {kind === 'expense' && (
          <label className="check">
            <input
              type="checkbox"
              checked={multiPayer}
              onChange={(e) => {
                setMultiPayer(e.target.checked);
                if (e.target.checked && !Object.keys(payerAmounts).length && payer) setPayerAmounts({ [payer]: amountText });
              }}
            />
            Pagaron varias personas
          </label>
        )}
        {multiPayer && kind === 'expense' && (
          <div className="card people">
            {group.members.map((m) => (
              <label key={m.id} className="person">
                <span className="grow">{m.name}</span>
                <input inputMode="decimal" placeholder="0,00" value={payerAmounts[m.id] ?? ''} onChange={(e) => setPayerAmounts({ ...payerAmounts, [m.id]: e.target.value })} />
              </label>
            ))}
            {paidSum !== amount && <p className="warn small">Pagado {formatMoney(paidSum, group.currency)} de {formatMoney(amount, group.currency)}</p>}
          </div>
        )}

        {kind !== 'transfer' && (
          <>
            <div className="row split-head">
              <h4 className="grow">{kind === 'income' ? 'Se reparte entre' : 'Para quién'}</h4>
              <select value={splitMode} onChange={(e) => setSplitMode(e.target.value as SplitMode)} aria-label="Modo de reparto">
                <option value="equal">Partes iguales</option>
                <option value="shares">Por partes</option>
                <option value="amounts">Por importes</option>
                <option value="percent">Por porcentaje</option>
              </select>
            </div>
            <div className="card people">
              <div className="person head">
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    const all = ids.every((id) => included[id]);
                    setIncluded(Object.fromEntries(ids.map((id) => [id, !all])));
                  }}
                >
                  {ids.every((id) => included[id]) ? 'Quitar a todos' : 'Todos'}
                </button>
              </div>
              {group.members.map((m) => (
                <div key={m.id} className={`person ${included[m.id] ? '' : 'off'}`}>
                  <label className="check grow">
                    <input type="checkbox" checked={!!included[m.id]} onChange={(e) => setIncluded({ ...included, [m.id]: e.target.checked })} />
                    {m.name}
                  </label>
                  {splitMode !== 'equal' && included[m.id] && (
                    <input
                      className="weight"
                      inputMode="decimal"
                      placeholder={splitMode === 'shares' ? '1' : splitMode === 'percent' ? '%' : '0,00'}
                      value={weights[m.id] ?? ''}
                      onChange={(e) => setWeights({ ...weights, [m.id]: e.target.value })}
                    />
                  )}
                  <span className="muted share">{preview[m.id] ? formatMoney(preview[m.id], group.currency) : '—'}</span>
                </div>
              ))}
              {remainder && <p className="warn small">{remainder}</p>}
            </div>
          </>
        )}

        <label className="field">
          <span>Nota (opcional)</span>
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Detalles, número de ticket, lo que sea útil…" />
        </label>

        {errors.length > 0 && (
          <ul className="errors">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        <button className="btn primary big wide" onClick={save} disabled={saving}>
          {editing ? 'Guardar cambios' : 'Agregar'}
        </button>
      </main>
    </>
  );
}
