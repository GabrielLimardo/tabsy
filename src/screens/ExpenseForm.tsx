import { useEffect, useMemo, useRef, useState } from 'react';
import { track } from '../app/analytics';
import { actorFor, createExpense, editGroup, newId, newRecurring, updateExpense, withRepeat, type ExpenseDraft } from '../data/ops';
import { parseRepeatCode, repeatCode } from '../domain/recurring';
import { repeatLabel } from '../ui/repeat';
import { budgetCrossing } from '../domain/categoryBudget';
import { rememberGroup } from '../app/lastGroup';
import { back, go } from '../app/router';
import { encodeFile, type Encoded } from '../app/files';
import { readReceipt, useOcr } from '../app/ocr';
import { useExpenses, useGroup, useSession, useStore } from '../app/store';
import { usePlus } from '../app/plus';
import { shareOf, validateExpense } from '../domain/balances';
import { CATEGORIES, OTHER, categoryName, firstGrapheme, guessCategory, lastGrapheme } from '../domain/categories';
import { CURRENCIES, convert, fetchRate, parseRate } from '../domain/currency';
import { fillRemainder, formatMoney, parseAmount, parseSum } from '../domain/money';
import { defaultPayer, needsSeat } from '../domain/people';
import { itemsTotal, splitByItems } from '../domain/receipt';
import { formatShortDay, suggestTitles, todayIso } from '../domain/text';
import { DEFAULT_REQUIRED, type Actor, type Attachment, type Expense, type ExpenseKind, type Group, type ReceiptItem, type RecurringExpense, type SplitMode } from '../domain/types';
import { locale, t } from '../i18n/i18n';
import { ItemsSheet } from '../ui/ItemsSheet';
import { WhoAmI } from '../ui/WhoAmI';
import { Loading, Segmented, TopBar, toast } from '../ui/ui';
import { PlusBadge } from '../ui/PlusBadge';

const centsToText = (c: number) => (c / 100).toFixed(2).replace('.', ',');
const bpToText = (bp: number) => (bp / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 });
const parsePercent = (s: string) => Math.round((Number(s.replace(',', '.')) || 0) * 100);

export function ExpenseForm({ groupId, expenseId, duplicateOf }: { groupId: string; expenseId?: string; duplicateOf?: string }) {
  const group = useGroup(groupId);
  const expenses = useExpenses(groupId);
  const session = useSession();
  if (!group || !expenses) return <Loading />;
  // Gasto nuevo sin saber quién eres: primero se elige el nombre (queda vinculado) y el pagador sale "yo".
  if (!expenseId && needsSeat(group, session.uid))
    return (
      <>
        <TopBar onBack />
        <main className="page">
          <WhoAmI group={group} />
        </main>
      </>
    );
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
  const { plus } = usePlus();
  const me = defaultPayer(group, session.uid, session.name);
  const ids = group.members.map((m) => m.id);
  const solo = group.members.length === 1;
  const required = group.required ?? DEFAULT_REQUIRED;
  const today = todayIso();

  const [kind, setKind] = useState<ExpenseKind>(template?.kind ?? 'expense');
  const [title, setTitle] = useState(template?.title ?? '');
  // '' = sin elegir: si la categoría no es obligatoria se adivina por el título.
  const [category, setCategory] = useState(template?.category ?? '');
  /** Un ref por fila de reparto, para devolver el foco al campo tras tocar "+". */
  const weightInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const [amountText, setAmountText] = useState(template ? centsToText(template.originalAmount ?? template.amount) : '');
  // Moneda en la que se pagó (por defecto la del grupo) y a cuánto se cambió.
  const [currency, setCurrency] = useState(template?.currency ?? group.currency);
  const [rateText, setRateText] = useState(template?.rate ? String(template.rate).replace('.', ',') : '');
  const [items, setItems] = useState<ReceiptItem[]>(template?.items ?? []);
  const [itemsOpen, setItemsOpen] = useState(false);
  // Comprobante: el ya guardado (al editar) o uno nuevo elegido ahora (se sube al guardar).
  const [receipt, setReceipt] = useState<Attachment | undefined>(editing?.receipt);
  const [pendingFile, setPendingFile] = useState<Encoded | null>(null);
  const [scanning, setScanning] = useState(false);
  const ocr = useOcr();
  const [newCat, setNewCat] = useState<{ emoji: string; name: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const amountInput = useRef<HTMLInputElement>(null);
  const [multiPayer, setMultiPayer] = useState(template ? Object.keys(template.payers).length > 1 : false);
  const [payer, setPayer] = useState<string | undefined>(template ? Object.keys(template.payers)[0] : me);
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
  // El desplegable "Para" esconde a quien paga, pero el valor guardado no se mueve solo: si pones
  // "De" a quien ya estaba en "Para", quedaban los dos en la misma persona y la transferencia se
  // rechazaba por ir de alguien a sí mismo, aunque en pantalla se vieran dos nombres distintos.
  useEffect(() => {
    if (kind === 'transfer' && recipient === payer) setRecipient(ids.find((i) => i !== payer) ?? '');
  }, [kind, payer, recipient, ids]);

  const [note, setNote] = useState(template?.note ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  /** Campos obligatorios que faltaron al tocar "Agregar": se marcan en rojo y se sube hasta el primero. */
  const [missing, setMissing] = useState<string[]>([]);
  const [showTitleSugg, setShowTitleSugg] = useState(false);
  const [saving, setSaving] = useState(false);
  /**
   * Los gastos que genera un gasto fijo llevan su id dentro: rec_<idDelFijo>_<añoMes>.
   * Así, al abrir uno, sabemos de qué regla salió y podemos dejar de repetirla desde acá.
   */
  const ruleId = editing?.id.startsWith('rec_') ? editing.id.split('_')[1] : undefined;
  const rule = (group.recurring ?? []).find((r) => r.id === ruleId);
  const [repeat, setRepeat] = useState(!!rule);
  const [repeatEvery, setRepeatEvery] = useState(() => repeatCode(rule));

  // El campo de importe suma: "12,50 + 3 + 8,20", como las partes de un ticket.
  const sum = parseSum(amountText);
  const originalAmount = sum?.total ?? 0;
  const foreign = currency !== group.currency;
  const rate = foreign ? parseRate(rateText) : 1;
  const amount = foreign ? (rate ? convert(originalAmount, rate) : 0) : originalAmount;
  const byItems = items.length > 0 && kind !== 'transfer';

  // Al elegir otra moneda proponemos el último cambio usado en el grupo, o la cotización del día.
  useEffect(() => {
    if (!foreign || rateText) return;
    const last = [...expenses].filter((e) => e.currency === currency && e.rate).sort((a, b) => b.createdAt - a.createdAt)[0];
    if (last?.rate) return setRateText(String(last.rate).replace('.', ','));
    let alive = true;
    void fetchRate(currency, group.currency).then((r) => {
      if (alive && r) setRateText(String(Math.round(r * 10000) / 10000).replace('.', ','));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currency]);
  const suggestions = useMemo(() => suggestTitles(expenses, title), [expenses, title]);
  const guessed = !category && !required.category ? guessCategory(title, expenses) : null;
  const shownCategory = category || guessed || (required.category ? '' : OTHER);

  /**
   * Valor de cada participante en "por importes"/"por porcentaje", con el autocompletado aplicado.
   * En "por importes" se puede escribir una cuenta, igual que en el importe de arriba: "10 + 5 - 2".
   */
  const effective = useMemo(() => {
    if (splitMode !== 'amounts' && splitMode !== 'percent') return {};
    const parse = splitMode === 'amounts' ? (s: string) => parseSum(s)?.total ?? 0 : parsePercent;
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
    const fullDays = Math.max(1, ...ids.filter((id) => included[id] && weights[id]?.trim()).map((id) => Math.round(Number(weights[id].replace(',', '.')) || 0)));
    if (solo) {
      mode = 'equal';
      split = { [ids[0]]: 1 };
    } else if (kind === 'transfer') {
      mode = 'amounts';
      split = recipient ? { [recipient]: amount } : {};
    } else if (byItems) {
      // Por productos del ticket: cada uno paga lo suyo (ya convertido a la moneda del grupo).
      mode = 'amounts';
      split = splitByItems(items, ids, amount);
    } else {
      for (const id of ids) {
        if (!included[id]) continue;
        if (splitMode === 'equal') split[id] = 1;
        else if (splitMode === 'shares') split[id] = weights[id]?.trim() ? Number(weights[id].replace(',', '.')) || 0 : 1;
        // Por días: vacío = estuvo todo el tiempo (los días del que más estuvo).
        else if (splitMode === 'days') split[id] = weights[id]?.trim() ? Math.max(0, Math.round(Number(weights[id].replace(',', '.')) || 0)) : fullDays;
        else split[id] = effective[id] ?? 0;
      }
    }
    const cat = shownCategory;
    const finalTitle = title.trim() || (cat ? t(categoryName(cat)) : '');
    return {
      kind,
      title: finalTitle,
      category: cat,
      amount,
      date,
      payers,
      splitMode: mode,
      split,
      note: note.trim() || undefined,
      currency: foreign ? currency : undefined,
      originalAmount: foreign ? originalAmount : undefined,
      rate: foreign && rate ? rate : undefined,
      items: items.length && kind !== 'transfer' ? items : undefined,
      receipt,
    };
  }, [kind, title, shownCategory, amount, date, multiPayer, payer, payerAmounts, splitMode, included, weights, effective, recipient, note, ids, solo, foreign, currency, originalAmount, rate, items, byItems, receipt]);

  const preview = draft.amount > 0 ? shareOf(draft) : {};

  /**
   * Cómo queda la lista de gastos fijos del grupo después de editar este gasto, o undefined si no
   * cambia nada. Marcar la casilla crea la regla; desmarcarla la saca; si ya estaba, le pasamos el
   * gasto recién editado para que los meses que vienen salgan con los datos nuevos.
   */
  const nextRecurring = (final: ExpenseDraft, actor: Actor): RecurringExpense[] | undefined => {
    const list = group.recurring ?? [];
    if (!repeat) return rule ? list.filter((r) => r.id !== rule.id) : undefined;
    const { receipt: _r, items: _i, date: _d, ...tpl } = final;
    const { every, interval } = parseRepeatCode(repeatEvery);
    if (!rule) return [...list, newRecurring(tpl, final.date, actor, every, interval)];
    return list.map((r) => (r.id === rule.id ? withRepeat({ ...r, template: tpl }, final.date, every, interval) : r));
  };

  const save = async () => {
    // El título vacío solo es error si es obligatorio (si no, usamos el nombre de la categoría).
    const errs = validateExpense({ ...draft, title: required.title ? title : draft.title }, required).map((e) => t(e));
    if (amountText.trim() && !sum) errs.unshift(t('No entiendo el importe. Usa números y +, p. ej. 12,50 + 3.'));
    if (foreign && !rate) errs.unshift(t('Escribe a cuánto se cambió la moneda.'));
    setErrors(errs);
    if (errs.length) {
      // En orden de pantalla: el primero que falta es al que se sube.
      const m = [
        required.category && !draft.category && 'category',
        required.title && !title.trim() && 'title',
        ((amountText.trim() && !sum) || draft.amount <= 0 || (foreign && !rate)) && 'amount',
        required.note && !note.trim() && 'note',
      ].filter(Boolean) as string[];
      setMissing(m);
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(m.length ? `[data-field="${m[0]}"]` : '.errors');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (m[0] === 'category') (el as HTMLDetailsElement).open = true;
        else el?.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true });
      });
      return;
    }
    setSaving(true);
    try {
      const actor = actorFor(group, session.uid, session.name);
      let final = draft;
      if (pendingFile) {
        // El comprobante va en su propio documento: la lista de gastos no lo descarga.
        const att: Attachment = { id: newId(), name: pendingFile.name, type: pendingFile.type, size: pendingFile.size };
        await repo.putFile({ ...att, groupId: group.id, data: pendingFile.data, createdBy: session.uid, createdAt: Date.now() });
        final = { ...draft, receipt: att };
      }
      rememberGroup(group.id);
      if (editing) {
        const w = updateExpense(group, editing, final, actor);
        if (w) await repo.commit(w);
        const recurring = nextRecurring(final, actor);
        if (recurring) {
          const r = editGroup(group, { name: group.name, emoji: group.emoji, members: group.members, recurring }, actor);
          if (r) await repo.patchGroup(group.id, r.groupPatch, r.event);
        }
        toast(w || recurring ? t('Cambios guardados') : t('No había cambios'));
        back(`/g/${group.id}`);
      } else {
        const w = createExpense(group, final, actor);
        await repo.commit(w);
        if (repeat) {
          // Gasto fijo: este mes ya quedó cargado; los próximos se cargan solos el mismo día.
          // Sin comprobante ni productos (son de este ticket puntual).
          const { receipt: _r, items: _i, date: _d, ...tpl } = final;
          const { every, interval } = parseRepeatCode(repeatEvery);
          const r = editGroup(group, { name: group.name, emoji: group.emoji, members: group.members, recurring: [...(group.recurring ?? []), newRecurring(tpl, final.date, actor, every, interval)] }, actor);
          if (r) await repo.patchGroup(group.id, r.groupPatch, r.event);
        }
        track('expense_added', { kind, split: final.splitMode, receipt: !!final.receipt, items: !!final.items?.length, foreign: !!final.currency, recurring: repeat });
        const crossing = budgetCrossing(expenses ?? [], final, group.categoryBudgets, today);
        if (crossing)
          toast(
            crossing.level === 'over'
              ? t('Te pasaste del presupuesto de {cat}: {spent} de {budget}', { cat: t(categoryName(final.category, group.categories)), spent: formatMoney(crossing.status.spent, group.currency), budget: formatMoney(crossing.status.budget, group.currency) })
              : t('Ya usaste el {pct} % del presupuesto de {cat} este mes', { pct: crossing.status.pct, cat: t(categoryName(final.category, group.categories)) }),
          );
        else toast(date > today ? t('Gasto programado para el {date}', { date: formatShortDay(date) }) : t('Gasto agregado'));
        go(`/g/${group.id}`, true);
      }
    } catch (e) {
      setErrors([t((e as Error).message)]);
    } finally {
      setSaving(false);
    }
  };

  /** Foto o archivo como comprobante (sin leerlo). */
  const attach = async (file: File | undefined) => {
    if (!file) return;
    try {
      const enc = await encodeFile(file, plus);
      setPendingFile(enc);
      setReceipt(undefined);
      return enc;
    } catch (e) {
      toast(t((e as Error).message));
    }
  };

  /** Foto del ticket: queda como comprobante y el lector (en el dispositivo) separa los productos. */
  const scan = async (file: File | undefined) => {
    const enc = await attach(file);
    if (!enc || !file) return;
    if (!enc.type.startsWith('image/')) {
      setItemsOpen(true);
      return;
    }
    setScanning(true);
    try {
      const r = await readReceipt(file);
      track('receipt_scanned', { found: r.items.length > 0 });
      if (r.items.length) setItems(r.items.map((i) => ({ name: i.name, amount: i.amount, who: [] })));
      if (!title.trim() && r.merchant) setTitle(r.merchant);
      if (r.date && r.date <= today) setDate(r.date);
      if (!r.items.length) toast(t('No encontré productos en la foto. Cárgalos a mano.'));
    } catch (e) {
      console.warn('readReceipt', e);
      toast(t('No se pudo leer el ticket. Puedes cargar los productos a mano.'));
    } finally {
      setScanning(false);
      setItemsOpen(true);
    }
  };

  const applyItems = (list: ReceiptItem[]) => {
    setItems(list);
    setAmountText(centsToText(itemsTotal(list)));
    setItemsOpen(false);
  };

  const saveNewCategory = async () => {
    if (!newCat) return;
    const emoji = firstGrapheme(newCat.emoji);
    const name = newCat.name.trim();
    if (!emoji || !name) return toast(t('Elige un emoji y un nombre.'));
    const custom = group.categories ?? [];
    if (!custom.some((c) => c.emoji === emoji)) {
      const r = editGroup(group, { name: group.name, emoji: group.emoji, members: group.members, categories: [...custom, { emoji, name }] }, actorFor(group, session.uid, session.name));
      if (r) await repo.patchGroup(group.id, r.groupPatch, r.event);
    }
    setCategory(emoji);
    setNewCat(null);
  };

  const remainder = (() => {
    if (kind === 'transfer' || solo || byItems) return null;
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
          <details className={'cat-picker' + (missing.includes('category') && !shownCategory ? ' missing' : '')} data-field="category">
            <summary aria-label={t('Categoría')} className={!shownCategory ? 'empty-cat' : ''}>
              {shownCategory || '?'}
              {required.category && <b className="req corner">*</b>}
            </summary>
            <div className="cat-grid">
              {newCat ? (
                <div className="new-cat">
                  <input
                    className="emoji-input"
                    value={newCat.emoji}
                    placeholder="🙂"
                    aria-label={t('Emoji')}
                    onChange={(e) => setNewCat({ ...newCat, emoji: lastGrapheme(e.target.value) })}
                  />
                  <input autoFocus value={newCat.name} placeholder={t('Nombre')} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} />
                  <div className="row">
                    <button type="button" className="btn ghost grow" onClick={() => setNewCat(null)}>
                      {t('Cancelar')}
                    </button>
                    <button
                      type="button"
                      className="btn primary grow"
                      onClick={async (e) => {
                        const details = e.currentTarget.closest('details') as HTMLDetailsElement;
                        await saveNewCategory();
                        details.open = false;
                      }}
                    >
                      {t('Guardar')}
                    </button>
                  </div>
                  <p className="muted small">{t('Usa cualquier emoji de tu teclado.')}</p>
                </div>
              ) : null}
              {!newCat &&
                [...CATEGORIES.filter((c) => c.emoji !== OTHER), ...(group.categories ?? []), CATEGORIES.find((c) => c.emoji === OTHER)!].map((c) => (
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
              {!newCat && (
                <button type="button" className="add-cat" onClick={() => setNewCat({ emoji: '', name: '' })}>
                  <span className="cat-emoji">＋</span>
                  <span className="cat-name">{t('Nueva')}</span>
                </button>
              )}
            </div>
          </details>
          <label className={'field grow' + (missing.includes('title') && !title.trim() ? ' missing' : '')} data-field="title">
            <Label text={t('Título')} required={required.title} />
            <input
              maxLength={300}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setShowTitleSugg(true);
              }}
              onBlur={() => setTimeout(() => setShowTitleSugg(false), 150)}
              placeholder={kind === 'transfer' ? t('Ej.: Bizum alquiler') : t('Ej.: Súper, cena, gasolina…')}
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
              {t(categoryName(shownCategory, group.categories))}
              {guessed && <span className="badge">{t('automática')}</span>}
            </>
          ) : missing.includes('category') ? (
            <span className="error">↑ {t('Falta la categoría: toca el icono para elegirla')}</span>
          ) : (
            <span className="warn">{t('Toca el icono para elegir la categoría')}</span>
          )}
        </p>

        <div className={'field' + (missing.includes('amount') && !(draft.amount > 0) ? ' missing' : '')} data-field="amount">
          <Label text={t('Importe')} required />
          <div className="amount-row">
            <select className="cur-select" value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label={t('Moneda')}>
              {[group.currency, ...CURRENCIES.filter((c) => c !== group.currency)].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <input
              ref={amountInput}
              className="amount-input grow"
              inputMode="decimal"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              placeholder="0,00"
            />
            <button
              type="button"
              className="plus-btn"
              aria-label={t('Sumar otra parte')}
              title={t('Sumar otra parte')}
              onClick={() => {
                setAmountText((a) => (a.trim() ? `${a.trim()} + ` : a));
                amountInput.current?.focus();
              }}
            >
              +
            </button>
          </div>
          {sum && sum.parts.length > 1 && (
            <p className="hint sum-hint">
              {sum.parts.map((p) => formatMoney(p, currency)).join(' + ')} = <b>{formatMoney(sum.total, currency)}</b>
            </p>
          )}
          {foreign && (
            <div className="rate-row">
              <span>1 {currency} =</span>
              <input inputMode="decimal" value={rateText} onChange={(e) => setRateText(e.target.value)} placeholder="0,00" aria-label={t('Tipo de cambio')} />
              <span>{group.currency}</span>
              {amount > 0 && (
                <span className="grow rate-result">
                  = <b>{formatMoney(amount, group.currency)}</b>
                </span>
              )}
            </div>
          )}
          {foreign && <p className="hint">{t('El grupo lleva las cuentas en {cur}: el gasto se guarda convertido, y se ve lo que pagaste en {orig}.', { cur: group.currency, orig: currency })}</p>}
        </div>

        <div className="receipt-tools">
          {ocr.status === 'ready' && (
            <button type="button" className="tool-btn" disabled={scanning} onClick={() => cameraInput.current?.click()}>
              <span>📷</span> {scanning ? t('Leyendo ticket…') : t('Escanear ticket')}
            </button>
          )}
          {kind !== 'transfer' && (
            <button type="button" className="tool-btn" onClick={() => setItemsOpen(true)}>
              <span>🧾</span> {t('Por productos')}
            </button>
          )}
          <button type="button" className="tool-btn" onClick={() => fileInput.current?.click()}>
            <span>📎</span> {t('Comprobante')}
            {plus && <PlusBadge small />}
          </button>
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (void scan(e.target.files?.[0]), (e.target.value = ''))} />
          <input ref={fileInput} type="file" accept="image/*,application/pdf" hidden onChange={(e) => (void attach(e.target.files?.[0]), (e.target.value = ''))} />
        </div>
        {(receipt || pendingFile) && (
          <div className="attach-chip">
            <span>📎</span>
            <span className="grow">{pendingFile?.name ?? receipt?.name}</span>
            <button
              type="button"
              className="icon-btn small-x"
              aria-label={t('Quitar comprobante')}
              onClick={() => {
                setReceipt(undefined);
                setPendingFile(null);
              }}
            >
              ✕
            </button>
          </div>
        )}
        {byItems && (
          <div className="card items-summary">
            <div className="grow">
              <b>🧾 {items.length === 1 ? t('1 producto') : t('{n} productos', { n: items.length })}</b> · {formatMoney(itemsTotal(items), currency)}
              {itemsTotal(items) !== originalAmount && originalAmount > 0 && (
                <div className="warn small">{t('El importe no coincide con los productos: se reparte en proporción.')}</div>
              )}
            </div>
            <button type="button" className="link-btn" onClick={() => setItemsOpen(true)}>
              {t('Editar')}
            </button>
            <button type="button" className="link-btn danger-link" onClick={() => setItems([])}>
              {t('Quitar')}
            </button>
          </div>
        )}
        {itemsOpen && <ItemsSheet items={items} members={group.members} currency={currency} onApply={applyItems} onClose={() => setItemsOpen(false)} />}

        <div className="row">
          {!multiPayer && !solo ? (
            <label className="field grow">
              <span>{kind === 'income' ? t('Lo recibió') : kind === 'transfer' ? t('De') : t('Pagó')}</span>
              <select value={payer ?? ''} onChange={(e) => setPayer(e.target.value)}>
                {!payer && <option value="" disabled>{t('Elige quién')}</option>}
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
        {kind !== 'transfer' && (
          <div className="repeat-row">
            <label className="check repeat-check grow">
              <input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />
              <span>
                🔁 {t('Repetir')}
                {repeat && <span className="muted small"> · {repeatLabel({ ...parseRepeatCode(repeatEvery), day: Math.min(Number(date.slice(8, 10)), 28), lastDate: date })}</span>}
              </span>
            </label>
            {repeat && (
              <select value={repeatEvery} onChange={(e) => setRepeatEvery(e.target.value)} aria-label={t('Cada cuánto')}>
                <option value="week:1">{t('Cada semana')}</option>
                <option value="week:2">{t('Cada 2 semanas')}</option>
                <option value="month:1">{t('Cada mes')}</option>
                <option value="month:2">{t('Cada 2 meses')}</option>
                <option value="month:3">{t('Cada 3 meses')}</option>
                <option value="month:6">{t('Cada 6 meses')}</option>
                <option value="year:1">{t('Cada año')}</option>
              </select>
            )}
          </div>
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

        {kind !== 'transfer' && !solo && byItems && (
          <>
            <h4 className="day">{t('Le toca a cada uno (por productos)')}</h4>
            <div className="card people">
              {group.members.map((m) => (
                <div key={m.id} className={`person ${preview[m.id] ? '' : 'off'}`}>
                  <span className="grow">{m.name}</span>
                  <span className="muted share">{preview[m.id] ? formatMoney(preview[m.id], group.currency) : '—'}</span>
                </div>
              ))}
            </div>
          </>
        )}
        {kind !== 'transfer' && !solo && !byItems && (
          <>
            <div className="row split-head">
              <h4 className="grow">{kind === 'income' ? t('Se reparte entre') : t('Para quién')}</h4>
              <select value={splitMode} onChange={(e) => setSplitMode(e.target.value as SplitMode)} aria-label={t('Modo de reparto')}>
                <option value="equal">{t('Partes iguales')}</option>
                <option value="shares">{t('Por partes')}</option>
                {/* "Por días" ya no se ofrece. Sigue ahí si el gasto que estás editando lo usaba,
                    para no obligarte a rehacer el reparto de un gasto viejo. */}
                {splitMode === 'days' && <option value="days">{t('Por días')}</option>}
                <option value="amounts">{t('Por importes')}</option>
                <option value="percent">{t('Por porcentaje')}</option>
              </select>
            </div>
            <div className="card people">
              <div className="person head">
                {splitMode === 'amounts' && <span className="muted small grow">{t('Escribe uno y el resto se completa solo. Puedes sumar: 10 + 5')}</span>}
                {splitMode === 'percent' && <span className="muted small grow">{t('Escribe uno y el resto se completa solo')}</span>}
                {splitMode === 'days' && <span className="muted small grow">{t('Días que estuvo cada uno. Vacío = todo el tiempo.')}</span>}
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
                        ref={(el) => {
                          weightInputs.current[m.id] = el;
                        }}
                        className={`weight ${auto ? 'auto' : ''}`}
                        inputMode="decimal"
                        placeholder={splitMode === 'shares' ? '1' : splitMode === 'days' ? t('días') : splitMode === 'percent' ? '%' : '0,00'}
                        value={value}
                        onFocus={(e) => auto && e.target.select()}
                        onChange={(e) => {
                          setWeights({ ...weights, [m.id]: e.target.value });
                          // Vacío mientras se escribe cuenta como 0 (el otro recibe el sobrante); al salir vacío vuelve a autocompletarse.
                          setTouched({ ...touched, [m.id]: true });
                        }}
                        onBlur={(e) => {
                          if (e.target.value.trim() === '') setTouched((tc) => ({ ...tc, [m.id]: false }));
                        }}
                      />
                    )}
                    {/* El teclado numérico del teléfono no trae "+": este botón lo pone, igual que en el importe de arriba. */}
                    {splitMode === 'amounts' && included[m.id] && (
                      <button
                        type="button"
                        className="plus-btn small"
                        aria-label={t('Sumar otra parte')}
                        title={t('Sumar otra parte')}
                        onClick={() => {
                          const base = (weights[m.id] ?? (auto ? centsToText(effective[m.id] ?? 0) : '')).trim();
                          if (base) {
                            setWeights({ ...weights, [m.id]: `${base} + ` });
                            setTouched({ ...touched, [m.id]: true });
                          }
                          weightInputs.current[m.id]?.focus();
                        }}
                      >
                        +
                      </button>
                    )}
                    <span className="muted share">{preview[m.id] ? formatMoney(preview[m.id], group.currency) : '—'}</span>
                  </div>
                );
              })}
              {remainder && <p className="warn small">{remainder}</p>}
            </div>
          </>
        )}

        <label className={'field' + (missing.includes('note') && !note.trim() ? ' missing' : '')} data-field="note">
          <Label text={required.note ? t('Nota') : t('Nota (opcional)')} required={required.note} />
          <textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Detalles, número de ticket, lo que sea útil…')} />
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
