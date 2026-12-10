import { useRef, useState } from 'react';
import { repeatLabel } from '../ui/repeat';
import { avatarFromFile } from '../app/files';
import { formatMoney, parseAmount } from '../domain/money';
import { actorFor, createGroup, editGroup, isGroupOwner, newId } from '../data/ops';
import { CURRENCIES } from '../domain/currency';
import { CATEGORIES, OTHER, categoryName, lastGrapheme } from '../domain/categories';
import { go } from '../app/router';
import { useExpenses, useGroup, useSession, useStore } from '../app/store';
import { DEFAULT_REQUIRED, GROUP_COLORS, type CustomCategory, type Group, type Member, type RecurringExpense, type RequiredFields, type UndoMode } from '../domain/types';
import { t } from '../i18n/i18n';
import { InviteSheet } from '../ui/InviteSheet';
import { Loading, MemberAvatar, Segmented, TopBar, toast } from '../ui/ui';

const EMOJIS = ['🏠', '✈️', '🏖️', '🍻', '🎉', '🚗', '🏔️', '🎟️', '💼', '❤️', '👨‍👩‍👧', '🎓'];

export function NewGroup() {
  const { repo } = useStore();
  const session = useSession();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🏠');
  const [color, setColor] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [people, setPeople] = useState<string[]>([session.name, '']);
  const [solo, setSolo] = useState(false);
  const [required, setRequired] = useState<RequiredFields>(DEFAULT_REQUIRED);
  const [error, setError] = useState('');

  const save = async () => {
    const names = (solo ? [people[0] || session.name] : people).map((p) => p.trim()).filter(Boolean);
    if (!name.trim()) return setError(t('Ponle un nombre al grupo.'));
    if (!solo && names.length < 2) return setError(t('Agrega al menos otra persona (o elige "Solo yo").'));
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) return setError(t('Hay nombres repetidos.'));
    const { group, event } = createGroup({ name, emoji, currency, memberNames: names, meIndex: 0 }, { uid: session.uid, name: names[0] });
    await repo.addGroup({ ...group, required, ...(color ? { color } : {}) }, event);
    // Recién creado y compartido: abrimos directo la hoja para mandar el link de invitación.
    go(solo ? `/g/${group.id}` : `/g/${group.id}?invite=new`, true);
  };

  return (
    <>
      <TopBar onBack="/" title={t('Nuevo grupo')} />
      <main className="page form">
        <Segmented<'shared' | 'solo'>
          value={solo ? 'solo' : 'shared'}
          onChange={(v) => setSolo(v === 'solo')}
          options={[
            ['shared', t('Con otras personas')],
            ['solo', t('Solo yo')],
          ]}
        />
        {solo && <p className="hint">{t('Para anotar tus propios gastos y ver en qué se te va el dinero. Sin saldos ni deudas.')}</p>}
        <EmojiPicker value={emoji} onChange={setEmoji} />
        <ColorPicker value={color} onChange={setColor} />
        <label className="field">
          <span>{t('Nombre')}</span>
          <input autoFocus maxLength={200} value={name} onChange={(e) => setName(e.target.value)} placeholder={solo ? t('Ej.: Mis gastos') : t('Ej.: Casa, Viaje a Roma…')} />
        </label>
        <label className="field">
          <span>{t('Moneda')}</span>
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {!solo && (
          <>
        <h4 className="day">{t('Participantes')}</h4>
        <div className="card people">
          {people.map((p, i) => (
            <div key={i} className="person">
              <input
                className="grow"
                value={p}
                placeholder={i === 0 ? t('Tú') : t('Persona {n}', { n: i + 1 })}
                onChange={(e) => {
                  const next = [...people];
                  next[i] = e.target.value;
                  if (i === next.length - 1 && e.target.value) next.push('');
                  setPeople(next);
                }}
              />
              {i === 0 && <span className="badge">{t('tú')}</span>}
            </div>
          ))}
        </div>
        <p className="hint">{t('Después puedes invitarlos con un link para que carguen gastos desde su móvil o navegador.')}</p>
          </>
        )}
        <RequiredPicker value={required} onChange={setRequired} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary big wide" onClick={save}>
          {t('Crear grupo')}
        </button>
      </main>
    </>
  );
}

/** Qué datos hay que completar sí o sí al cargar un gasto en este grupo. */
function RequiredPicker({ value, onChange }: { value: RequiredFields; onChange: (v: RequiredFields) => void }) {
  const items: [keyof RequiredFields, string][] = [
    ['title', t('Título')],
    ['category', t('Categoría')],
    ['note', t('Nota')],
  ];
  return (
    <>
      <h4 className="day">{t('Obligatorio al cargar un gasto')}</h4>
      <div className="card people">
        <div className="person muted small">{t('El importe siempre es obligatorio. Si la categoría no es obligatoria, se elige sola según el título.')}</div>
        {items.map(([k, label]) => (
          <label key={k} className="check person">
            <input type="checkbox" checked={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.checked })} />
            {label}
          </label>
        ))}
      </div>
    </>
  );
}

function EmojiPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const custom = !EMOJIS.includes(value);
  return (
    <div className="emoji-pick">
      {EMOJIS.map((e) => (
        <button key={e} type="button" className={e === value ? 'on' : ''} onClick={() => onChange(e)}>
          {e}
        </button>
      ))}
      {/* Cualquier emoji del teclado del teléfono: no hace falta una lista enorme dentro de la app. */}
      <input
        className={`emoji-input ${custom ? 'on' : ''}`}
        value={custom ? value : ''}
        placeholder="＋"
        aria-label={t('Otro emoji (del teclado)')}
        title={t('Otro emoji (del teclado)')}
        onChange={(e) => {
          const g = lastGrapheme(e.target.value);
          if (g) onChange(g);
        }}
      />
    </div>
  );
}

/** Categorías propias del grupo: emoji de cualquier teclado + nombre. */
/** Presupuesto mensual por categoría: un importe por categoría (vacío = sin tope). */
function CategoryBudgetsEditor({ value, onChange, categories, currency }: { value: Record<string, string>; onChange: (v: Record<string, string>) => void; categories: CustomCategory[]; currency: string }) {
  const all = [...CATEGORIES.filter((c) => c.emoji !== OTHER).map((c) => c.emoji), ...categories.map((c) => c.emoji), OTHER];
  const set = Object.values(value).filter((v) => v.trim()).length;
  return (
    <details className="card cat-budgets">
      <summary>
        💰 {t('Presupuesto mensual por categoría')}
        {set > 0 && <span className="muted small"> · {set}</span>}
      </summary>
      <p className="hint">{t('Avisa al llegar al 80 % y al pasarse. Vacío = sin tope.')}</p>
      {all.map((emoji) => (
        <label key={emoji} className="cat-budget-row">
          <span className="cat-emoji">{emoji}</span>
          <span className="grow small">{t(categoryName(emoji, categories))}</span>
          <input inputMode="decimal" value={value[emoji] ?? ''} placeholder={currency} onChange={(e) => onChange({ ...value, [emoji]: e.target.value })} />
        </label>
      ))}
    </details>
  );
}

function CategoriesEditor({ value, onChange }: { value: CustomCategory[]; onChange: (v: CustomCategory[]) => void }) {
  const [emoji, setEmoji] = useState('');
  const [name, setName] = useState('');
  const add = () => {
    if (!emoji || !name.trim() || value.some((c) => c.emoji === emoji)) return;
    onChange([...value, { emoji, name: name.trim() }]);
    setEmoji('');
    setName('');
  };
  return (
    <>
      <h4 className="day">{t('Categorías propias')}</h4>
      <div className="card people">
        {value.map((c) => (
          <div key={c.emoji} className="person">
            <span className="cat-emoji">{c.emoji}</span>
            <span className="grow">{c.name}</span>
            <button type="button" className="icon-btn small-x" aria-label={t('Quitar')} onClick={() => onChange(value.filter((x) => x.emoji !== c.emoji))}>
              ✕
            </button>
          </div>
        ))}
        <div className="person">
          <input className="emoji-input" value={emoji} placeholder="🙂" aria-label={t('Emoji')} onChange={(e) => setEmoji(lastGrapheme(e.target.value))} />
          <input className="grow" maxLength={200} value={name} placeholder={t('Nombre')} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <button type="button" className="btn" disabled={!emoji || !name.trim()} onClick={add}>
            {t('Agregar')}
          </button>
        </div>
      </div>
      <p className="hint">{t('Usa cualquier emoji de tu teclado.')}</p>
    </>
  );
}

export function EditGroup({ groupId }: { groupId: string }) {
  const group = useGroup(groupId);
  const expenses = useExpenses(groupId);
  if (!group || !expenses) return <Loading />;
  return <EditGroupForm group={group} usedIds={new Set(expenses.filter((e) => !e.deleted).flatMap((e) => [...Object.keys(e.payers), ...Object.keys(e.split)]))} />;
}

function EditGroupForm({ group, usedIds }: { group: Group; usedIds: Set<string> }) {
  const { repo } = useStore();
  const session = useSession();
  const [name, setName] = useState(group.name);
  const [emoji, setEmoji] = useState(group.emoji);
  const [members, setMembers] = useState<Member[]>(group.members);
  const [required, setRequired] = useState<RequiredFields>(group.required ?? DEFAULT_REQUIRED);
  const [categories, setCategories] = useState<CustomCategory[]>(group.categories ?? []);
  const [undo, setUndo] = useState<UndoMode>(group.undo ?? 'all');
  const [color, setColor] = useState(group.color ?? '');
  const [recurring, setRecurring] = useState<RecurringExpense[]>(group.recurring ?? []);
  const [editingLook, setEditingLook] = useState<string | null>(null);
  const [budgetText, setBudgetText] = useState(group.budget ? (group.budget / 100).toFixed(2).replace('.', ',') : '');
  const [catBudgetText, setCatBudgetText] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(group.categoryBudgets ?? {}).map(([k, v]) => [k, (v / 100).toFixed(2).replace('.', ',')])),
  );
  const owner = isGroupOwner(group, session.uid);
  const [error, setError] = useState('');
  const [inviting, setInviting] = useState(false);

  const save = async () => {
    const clean = members.map((m) => ({ ...m, name: m.name.trim() })).filter((m) => m.name);
    if (!name.trim()) return setError(t('El grupo necesita un nombre.'));
    if (!clean.length) return setError(t('El grupo necesita al menos una persona.'));
    if (new Set(clean.map((m) => m.name.toLowerCase())).size !== clean.length) return setError(t('Hay nombres repetidos.'));
    const budget = budgetText.trim() ? parseAmount(budgetText) : 0;
    if (budget === null || budget < 0) return setError(t('No entiendo el presupuesto. Usa números, p. ej. 1500.'));
    const categoryBudgets: Record<string, number> = {};
    for (const [k, v] of Object.entries(catBudgetText)) {
      if (!v.trim()) continue;
      const c = parseAmount(v);
      if (c === null || c < 0) return setError(t('No entiendo el presupuesto. Usa números, p. ej. 1500.'));
      if (c > 0) categoryBudgets[k] = c;
    }
    const r = editGroup(
      group,
      { name: name.trim(), emoji, members: clean, required, categories, color, recurring, budget, categoryBudgets, ...(owner ? { undo } : {}) },
      actorFor(group, session.uid, session.name),
    );
    if (r) await repo.patchGroup(group.id, r.groupPatch, r.event);
    toast(r ? t('Grupo actualizado') : t('No había cambios'));
    go(`/g/${group.id}`, true);
  };

  const linkedName = (memberId: string) => (Object.values(group.links).includes(memberId) ? t('con cuenta') : '');

  return (
    <>
      <TopBar onBack={`/g/${group.id}`} title={t('Editar grupo')} />
      <main className="page form">
        <EmojiPicker value={emoji} onChange={setEmoji} />
        <ColorPicker value={color} onChange={setColor} />
        <label className="field">
          <span>{t('Nombre')}</span>
          <input maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field">
          <span>{t('Moneda')}</span>
          <div className="muted">{group.currency} ({t('no se puede cambiar con gastos cargados')})</div>
        </div>
        <label className="field">
          <span>{t('Presupuesto (opcional)')}</span>
          <input inputMode="decimal" value={budgetText} onChange={(e) => setBudgetText(e.target.value)} placeholder={`${t('Ej.:')} 1500 ${group.currency}`} />
        </label>
        <h4 className="day">{t('Participantes')}</h4>
        <div className="card people">
          {members.map((m, i) => (
            <div key={m.id} className="person">
              <button type="button" className="avatar-btn" aria-label={t('Avatar de {name}', { name: m.name })} onClick={() => setEditingLook(m.id)}>
                <MemberAvatar member={m} name={m.name || '?'} size={34} />
              </button>
              <input
                className="grow"
                value={m.name}
                onChange={(e) => {
                  const next = [...members];
                  next[i] = { ...m, name: e.target.value };
                  setMembers(next);
                }}
              />
              {linkedName(m.id) && <span className="badge">{linkedName(m.id)}</span>}
              {!usedIds.has(m.id) && !linkedName(m.id) && (
                <button className="icon-btn" aria-label={t('Quitar a {name}', { name: m.name })} onClick={() => setMembers(members.filter((x) => x.id !== m.id))}>
                  ✕
                </button>
              )}
            </div>
          ))}
          <button className="link-btn" onClick={() => setMembers([...members, { id: newId(8), name: '' }])}>
            + {t('Agregar participante')}
          </button>
        </div>
        <p className="hint">{t('Solo se puede quitar a quien no participa en ningún gasto. Toca un avatar para ponerle emoji, foto o alias para cobrar.')}</p>
        {editingLook && (
          <AvatarSheet
            member={members.find((m) => m.id === editingLook)!}
            onChange={(m) => setMembers(members.map((x) => (x.id === m.id ? m : x)))}
            onClose={() => setEditingLook(null)}
          />
        )}
        <button className="btn ghost wide" onClick={() => setInviting(true)}>
          {t('Invitar con un link')}
        </button>
        {inviting && <InviteSheet group={group} onClose={() => setInviting(false)} />}
        <RequiredPicker value={required} onChange={setRequired} />
        <CategoriesEditor value={categories} onChange={setCategories} />
        <CategoryBudgetsEditor value={catBudgetText} onChange={setCatBudgetText} categories={categories} currency={group.currency} />
        {recurring.length > 0 && (
          <>
            <h4 className="day">🔁 {t('Gastos fijos')}</h4>
            <div className="card people">
              {recurring.map((r) => (
                <div key={r.id} className="person">
                  <span className="cat-emoji">{r.template.category}</span>
                  <span className="grow">
                    {r.template.title}
                    <span className="muted small"> · {repeatLabel(r)}</span>
                  </span>
                  <span className="small">{formatMoney(r.template.amount, group.currency)}</span>
                  <button type="button" className="icon-btn small-x" aria-label={t('Dejar de repetir')} onClick={() => setRecurring(recurring.filter((x) => x.id !== r.id))}>
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <p className="hint">{t('Se cargan solos. Quitarlo no borra los gastos ya cargados.')}</p>
          </>
        )}
        {group.members.length > 1 && (
          <>
            <h4 className="day">{t('Quién puede deshacer cambios en Actividad')}</h4>
            {owner ? (
              <select className="plain-select" value={undo} onChange={(e) => setUndo(e.target.value as UndoMode)}>
                <option value="all">{t('Todos')}</option>
                <option value="owner">{t('Solo quien creó el grupo')}</option>
                <option value="off">{t('Nadie')}</option>
              </select>
            ) : (
              <p className="hint">{t('Lo decide quien creó el grupo.')}</p>
            )}
          </>
        )}
        {error && <p className="error">{error}</p>}
        <button className="btn primary big wide" onClick={save}>
          {t('Guardar')}
        </button>
      </main>
    </>
  );
}

/** Color del grupo (se ve en la lista de grupos y en el encabezado). */
function ColorPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="color-pick" role="radiogroup" aria-label={t('Color')}>
      <button type="button" className={`swatch none ${value ? '' : 'on'}`} aria-label={t('Sin color')} onClick={() => onChange('')}>
        ∅
      </button>
      {GROUP_COLORS.map((c) => (
        <button key={c} type="button" className={`swatch ${value === c ? 'on' : ''}`} style={{ background: c }} aria-label={c} onClick={() => onChange(c)} />
      ))}
    </div>
  );
}

const AVATAR_EMOJIS = ['😎', '🦊', '🐼', '🐸', '🦁', '🐙', '👽', '🤠', '🧉', '⚽', '🎸', '🌵'];

/** Emoji o foto de un participante (la foto se achica a 96 px antes de guardarse en el grupo). */
function AvatarSheet({ member, onChange, onClose }: { member: Member; onChange: (m: Member) => void; onClose: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Member>) => onChange({ ...member, emoji: undefined, photo: undefined, ...patch });
  const setAlias = (payAlias: string) => onChange({ ...member, payAlias: payAlias || undefined });
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <section className="sheet" role="dialog" aria-label={t('Avatar de {name}', { name: member.name })}>
        <div className="sheet-grip" />
        <div className="avatar-preview">
          <MemberAvatar member={member} name={member.name || '?'} size={72} />
          <h3>{member.name}</h3>
        </div>
        <div className="emoji-pick">
          {AVATAR_EMOJIS.map((e) => (
            <button key={e} type="button" className={member.emoji === e ? 'on' : ''} onClick={() => set({ emoji: e })}>
              {e}
            </button>
          ))}
          <input
            className={`emoji-input ${member.emoji && !AVATAR_EMOJIS.includes(member.emoji) ? 'on' : ''}`}
            value={member.emoji && !AVATAR_EMOJIS.includes(member.emoji) ? member.emoji : ''}
            placeholder="＋"
            aria-label={t('Otro emoji (del teclado)')}
            onChange={(e) => {
              const g = lastGrapheme(e.target.value);
              if (g) set({ emoji: g });
            }}
          />
        </div>
        <div className="row-btns">
          <button type="button" className="btn wide" onClick={() => file.current?.click()}>
            📷 {t('Foto')}
          </button>
          <button type="button" className="btn ghost wide" onClick={() => set({})}>
            {t('Iniciales')}
          </button>
        </div>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              set({ photo: await avatarFromFile(f) });
            } catch (err) {
              toast(t((err as Error).message));
            }
          }}
        />
        <label className="field">
          <span>💳 {t('Alias para cobrar (opcional)')}</span>
          <input value={member.payAlias ?? ''} maxLength={80} onChange={(e) => setAlias(e.target.value)} placeholder={t('Alias, Bizum, IBAN o enlace: paypal.me/…')} />
        </label>
        <button type="button" className="btn primary wide" onClick={onClose}>
          {t('Listo')}
        </button>
        <p className="hint">{t('Se guarda al tocar «Guardar».')}</p>
      </section>
    </>
  );
}
