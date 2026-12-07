import { useMemo, useState } from 'react';
import { actorFor, createExpense, updateExpense, type ExpenseDraft } from '../data/ops';
import { back, go } from '../app/router';
import { useExpenses, useGroup, useSession, useStore } from '../app/store';
import { shareOf, validateExpense } from '../domain/balances';
import { CATEGORIES, OTHER, categoryName, guessCategory } from '../domain/categories';
import { fillRemainder, formatMoney, parseAmount } from '../domain/money';
import { formatShortDay, suggestTitles, todayIso } from '../domain/text';
import { DEFAULT_REQUIRED, type Expense, type ExpenseKind, type Group, type SplitMode } from '../domain/types';
import { locale, t } from '../i18n/i18n';
import { Loading, Segmented, TopBar, toast } from '../ui/ui';

const centsToText = (c: number) => (c / 100).toFixed(2).replace('.', ',');
const bpToText = (bp: number) => (bp / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 });
const parsePercent = (s: string) => Math.round((Number(s.replace(',', '.')) || 0) * 100);

export function ExpenseForm({ groupId, expenseId, duplicateOf }: { groupId: string; expenseId?: string; duplicateOf?: string }) {
  const group = useGroup(groupId);
  const expenses = useExpenses(groupId);
  if (!group || !expenses) return <Loading />;
  const editing = expenseId ? expenses.find((e) => e.id === expenseId) : undefined;
  const template = editing ?? (duplicateOf ? expenses.find((e) => e.id === duplicateOf) : undefined);
  if (expenseId && !editing) return <Loading />;
  return <Form key={expenseId ?? duplicateOf ?? 'new'} group={group} expenses={expenses} editing={editing} template={template} />;
}

function Label({ text, required }: { text: string; required?: boolean }) {
  return (
    <span>
      {text}
      {required && <b className="req"> *</b>}
    </span>
  );
}

function Form({ group, expenses, editing, template }: { group: Group; expenses: Expense[]; editing?: Expense; template?: Expense }) {
  const { repo } = useStore();
  const session = useSession();
  const me = group.links[session.uid] ?? group.members[0]?.id;
  const ids = group.members.map((m) => m.id);
  const solo = group.members.length === 1;
  const required = group.required ?? DEFAULT_REQUIRED;
  const today = todayIso();

  const [kind, setKind] = useState<ExpenseKind>(template?.kind ?? 'expense');
  const [title, setTitle] = useState(template?.title ?? '');
  // '' = sin elegir: si la categoría no es obligatoria se adivina por el título.
  const [category, setCategory] = useState(template?.category ?? '');
  const [amountText, setAmountText] = useState(template ? centsToText(template.amount) : '');
  const [multiPayer, setMultiPayer] = useState(template ? Object.keys(template.payers).length > 1 : false);
  const [payer, setPayer] = useState(template ? Object.keys(template.payers)[0] : me);
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>(
    template ? Object.fromEntries(Object.entries(template.payers).map(([k, v]) => [k, centsToText(v)])) : {},
  );
  // Si se duplica, la fecha es hoy; si se edita, la original.
  const [date, setDate] = useState(editing?.date ?? today);
  const [splitMode, setSplitMode] = useState<SplitMode>(template?.splitMode ?? 'equal');
  // Todos incluidos por defecto.
  const [included, setIncluded] = useState<Record<string, boolean>>(
    Object.fromEntries(ids.map((id) => [id, template ? (template.split[id] ?? 0) > 0 : true])),
  );
  const [weights, setWeights] = useState<Record<string, string>>(() => {
    if (!template) return {};
    const tp = template;
    return Object.fromEntries(
      Object.entries(tp.split).map(([k, v]) => [k, tp.splitMode === 'amounts' ? centsToText(v) : tp.splitMode === 'percent' ? bpToText(v) : String(v)]),
    );
  });
  // Importes/porcentajes escritos a mano; el resto se autocompleta.
  const [touched, setTouched] = useState<Record<string, boolean>>(() =>
    template && (template.splitMode === 'amounts' || template.splitMode === 'percent') ? Object.fromEntries(Object.keys(template.split).map((k) => [k, true])) : {},
  );
  const [recipient, setRecipient] = useState(template?.kind === 'transfer' ? Object.keys(template.split)[0] : (ids.find((i) => i !== me) ?? ''));
  const [note, setNote] = useState(template?.note ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const [showTitleSugg, setShowTitleSugg] = useState(false);
  const [saving, setSaving] = useState(false);

  const amount = parseAmount(amountText) ?? 0;
  const suggestions = useMemo(() => suggestTitles(expenses, title), [expenses, title]);
  const guessed = !category && !required.category ? guessCategory(title, expenses) : null;
  const shownCategory = category || guessed || (required.category ? '' : OTHER);

  /** Valor de cada participante en "por importes"/"por porcentaje", con el autocompletado aplicado. */
  const effective = useMemo(() => {
    if (splitMode !== 'amounts' && splitMode !== 'percent') return {};
    const parse = splitMode === 'amounts' ? (s: string) => parseAmount(s) ?? 0 : parsePercent;
    const total = splitMode === 'amounts' ? amount : 10000;
    const inc = ids.filter((id) => included[id]);
    const fixed = Object.fromEntries(inc.filter((id) => touched[id]).map((id) => [id, parse(weights[id] ?? '')]));
    return { ...fixed, ...fillRemainder(total, fixed, inc.filter((id) => !touched[id])) };
  }, [splitMode, amount, ids, included, touched, weights]);

  const draft: ExpenseDraft = useMemo(() => {
    const payers: Record<string, number> = solo
      ? { [ids[0]]: amount }
      : multiPayer
        ? Object.fromEntries(Object.entries(payerAmounts).map(([k, v]) => [k, parseAmount(v) ?? 0]).filter(([, v]) => (v as number) > 0))
        : payer
          ? { [payer]: amount }
          : {};
    let split: Record<string, number> = {};
    let mode = splitMode;
    if (solo) {
      mode = 'equal';
      split = { [ids[0]]: 1 };
    } else if (kind === 'transfer') {
      mode = 'amounts';
      split = recipient ? { [recipient]: amount } : {};
    } else {
      for (const id of ids) {
        if (!included[id]) continue;
        if (splitMode === 'equal') split[id] = 1;
        else if (splitMode === 'shares') split[id] = weights[id]?.trim() ? Number(weights[id].replace(',', '.')) || 0 : 1;
        else split[id] = effective[id] ?? 0;
      }
    }
    const cat = shownCategory;
    const finalTitle = title.trim() || (cat ? t(categoryName(cat)) : '');
    return { kind, title: finalTitle, category: cat, amount, date, payers, splitMode: mode, split, note: note.trim() || undefined };
  }, [kind, title, shownCategory, amount, date, multiPayer, payer, payerAmounts, splitMode, included, weights, effective, recipient, note, ids, solo]);

  const preview = draft.amount > 0 ? shareOf(draft) : {};

  const save = async () => {
    // El título vacío solo es error si es obligatorio (si no, usamos el nombre de la categoría).
    const errs = validateExpense({ ...draft, title: required.title ? title : draft.title }, required).map((e) => t(e));
    setErrors(errs);
    if (errs.length) return;
    setSaving(true);
    try {
      const actor = actorFor(group, session.uid, session.name);
      if (editing) {
        const w = updateExpense(group, editing, draft, actor);
        if (w) await repo.commit(w);
        toast(w ? t('Cambios guardados') : t('No había cambios'));
        back(`/g/${group.id}`);
      } else {
        const w = createExpense(group, draft, actor);
        await repo.commit(w);
        toast(date > today ? t('Gasto programado para el {date}', { date: formatShortDay(date) }) : t('Gasto agregado'));
        go(`/g/${group.id}`, true);
      }
    } catch (e) {
      setErrors([t((e as Error).message)]);
    } finally {
      setSaving(false);
    }
  };

  const remainder = (() => {
    if (kind === 'transfer' || solo) return null;
    const sum = Object.values(draft.split).reduce((a, b) => a + b, 0);
    if (splitMode === 'amounts') {
      if (amount - sum > 0) return t('Faltan asignar {x}', { x: formatMoney(amount - sum, group.currency) });
      if (amount - sum < 0) return t('Te pasaste por {x}', { x: formatMoney(sum - amount, group.currency) });
    }
    if (splitMode === 'percent' && sum !== 10000) return t('Suman {x} % de 100 %', { x: (sum / 100).toLocaleString(locale()) });
    return null;
  })();
  const paidSum = Object.values(draft.payers).reduce((a, b) => a + b, 0);

  return (
    <>
      <TopBar onBack={true} title={editing ? t('Editar gasto') : t('Nuevo gasto')} />
      <main className="page form">
        <Segmented<ExpenseKind>
          value={kind}
          onChange={setKind}
          options={
            solo
              ? [
                  ['expense', t('Gasto')],
                  ['income', t('Ingreso')],
                ]
              : [
                  ['expense', t('Gasto')],
                  ['income', t('Ingreso')],
                  ['transfer', t('Transferencia')],
                ]
          }
        />

        <div className="row">
          <details className="cat-picker">
            <summary aria-label={t('Categoría')} className={!shownCategory ? 'empty-cat' : ''}>
              {shownCategory || '?'}
              {required.category && <b className="req corner">*</b>}
            </summary>
            <div className="cat-grid">
              {CATEGORIES.map((c) => (
                <button
                  key={c.emoji}
                  type="button"
                  className={c.emoji === category ? 'on' : ''}
                  onClick={(e) => {
                    setCategory(c.emoji);
                    (e.currentTarget.closest('details') as HTMLDetailsElement).open = false;
                  }}
                >
                  <span className="cat-emoji">{c.emoji}</span>
                  <span className="cat-name">{t(c.name)}</span>
                </button>
              ))}
            </div>
          </details>
          <label className="field grow">
            <Label text={t('Título')} required={required.title} />
            <input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setShowTitleSugg(true);
              }}
              onBlur={() => setTimeout(() => setShowTitleSugg(false), 150)}
              placeholder={kind === 'transfer' ? t('Ej.: Bizum alquiler') : t('Ej.: Súper, cena, nafta…')}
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
        <p className="hint cat-hint">
          {shownCategory ? (
            <>
              {t(categoryName(shownCategory))}
              {guessed && <span className="badge">{t('automática')}</span>}
            </>
          ) : (
            <span className="warn">{t('Tocá el ícono para elegir la categoría')}</span>
          )}
        </p>

        <label className="field">
          <Label text={t('Importe ({cur})', { cur: group.currency })} required />
          <input className="amount-input" inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="0,00" />
        </label>

        <div className="row">
          {!multiPayer && !solo ? (
            <label className="field grow">
              <span>{kind === 'income' ? t('Lo recibió') : kind === 'transfer' ? t('De') : t('Pagó')}</span>
              <select value={payer} onChange={(e) => setPayer(e.target.value)}>
                {group.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.id === group.links[session.uid] ? ` (${t('yo')})` : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {kind === 'transfer' ? (
            <label className="field grow">
              <span>{t('Para')}</span>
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
            <label className={`field ${solo || multiPayer ? 'grow' : ''}`}>
              <span>{t('Fecha')}</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          )}
        </div>
        {date > today && kind !== 'transfer' && (
          <p className="hint future-hint">📅 {t('Gasto a futuro: no cuenta en el saldo hasta el {date}.', { date: formatShortDay(date) })}</p>
        )}

        {kind === 'expense' && !solo && (
          <label className="check">
            <input
              type="checkbox"
              checked={multiPayer}
              onChange={(e) => {
                setMultiPayer(e.target.checked);
                if (e.target.checked && !Object.keys(payerAmounts).length && payer) setPayerAmounts({ [payer]: amountText });
              }}
            />
            {t('Pagaron varias personas')}
          </label>
        )}
        {multiPayer && kind === 'expense' && !solo && (
          <div className="card people">
            {group.members.map((m) => (
              <label key={m.id} className="person">
                <span className="grow">{m.name}</span>
                <input inputMode="decimal" placeholder="0,00" value={payerAmounts[m.id] ?? ''} onChange={(e) => setPayerAmounts({ ...payerAmounts, [m.id]: e.target.value })} />
              </label>
            ))}
            {paidSum !== amount && (
              <p className="warn small">{t('Pagado {x} de {y}', { x: formatMoney(paidSum, group.currency), y: formatMoney(amount, group.currency) })}</p>
            )}
          </div>
        )}

        {kind !== 'transfer' && !solo && (
          <>
            <div className="row split-head">
              <h4 className="grow">{kind === 'income' ? t('Se reparte entre') : t('Para quién')}</h4>
              <select value={splitMode} onChange={(e) => setSplitMode(e.target.value as SplitMode)} aria-label={t('Modo de reparto')}>
                <option value="equal">{t('Partes iguales')}</option>
                <option value="shares">{t('Por partes')}</option>
                <option value="amounts">{t('Por importes')}</option>
                <option value="percent">{t('Por porcentaje')}</option>
              </select>
            </div>
            <div className="card people">
              <div className="person head">
                {(splitMode === 'amounts' || splitMode === 'percent') && <span className="muted small grow">{t('Escribí uno y el resto se completa solo')}</span>}
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    const all = ids.every((id) => included[id]);
                    setIncluded(Object.fromEntries(ids.map((id) => [id, !all])));
                  }}
                >
                  {ids.every((id) => included[id]) ? t('Quitar a todos') : t('Todos')}
                </button>
              </div>
              {group.members.map((m) => {
                const auto = (splitMode === 'amounts' || splitMode === 'percent') && !touched[m.id];
                const value = auto ? (splitMode === 'amounts' ? centsToText(effective[m.id] ?? 0) : bpToText(effective[m.id] ?? 0)) : (weights[m.id] ?? '');
                return (
                  <div key={m.id} className={`person ${included[m.id] ? '' : 'off'}`}>
                    <label className="check grow">
                      <input type="checkbox" checked={!!included[m.id]} onChange={(e) => setIncluded({ ...included, [m.id]: e.target.checked })} />
                      {m.name}
                    </label>
                    {splitMode !== 'equal' && included[m.id] && (
                      <input
                        className={`weight ${auto ? 'auto' : ''}`}
                        inputMode="decimal"
                        placeholder={splitMode === 'shares' ? '1' : splitMode === 'percent' ? '%' : '0,00'}
                        value={value}
                        onFocus={(e) => auto && e.target.select()}
                        onChange={(e) => {
                          setWeights({ ...weights, [m.id]: e.target.value });
                          setTouched({ ...touched, [m.id]: e.target.value.trim() !== '' });
                        }}
                      />
                    )}
                    <span className="muted share">{preview[m.id] ? formatMoney(preview[m.id], group.currency) : '—'}</span>
                  </div>
                );
              })}
              {remainder && <p className="warn small">{remainder}</p>}
            </div>
          </>
        )}

        <label className="field">
          <Label text={required.note ? t('Nota') : t('Nota (opcional)')} required={required.note} />
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Detalles, número de ticket, lo que sea útil…')} />
        </label>

        {errors.length > 0 && (
          <ul className="errors">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        <button className="btn primary big wide" onClick={save} disabled={saving}>
          {editing ? t('Guardar cambios') : t('Agregar')}
        </button>
      </main>
    </>
  );
}
