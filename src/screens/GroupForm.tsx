import { useState } from 'react';
import { actorFor, createGroup, editGroup, newId } from '../data/ops';
import { go } from '../app/router';
import { useExpenses, useGroup, useSession, useStore } from '../app/store';
import { DEFAULT_REQUIRED, type Group, type Member, type RequiredFields } from '../domain/types';
import { t } from '../i18n/i18n';
import { InviteSheet } from '../ui/InviteSheet';
import { Loading, Segmented, TopBar, toast } from '../ui/ui';

const EMOJIS = ['🏠', '✈️', '🏖️', '🍻', '🎉', '🚗', '🏔️', '🎟️', '💼', '❤️', '👨‍👩‍👧', '🎓'];
const CURRENCIES = ['EUR', 'USD', 'ARS', 'GBP', 'MXN', 'CLP', 'COP', 'BRL'];

export function NewGroup() {
  const { repo } = useStore();
  const session = useSession();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🏠');
  const [currency, setCurrency] = useState('EUR');
  const [people, setPeople] = useState<string[]>([session.name, '']);
  const [solo, setSolo] = useState(false);
  const [required, setRequired] = useState<RequiredFields>(DEFAULT_REQUIRED);
  const [error, setError] = useState('');

  const save = async () => {
    const names = (solo ? [people[0] || session.name] : people).map((p) => p.trim()).filter(Boolean);
    if (!name.trim()) return setError(t('Ponele un nombre al grupo.'));
    if (!solo && names.length < 2) return setError(t('Agregá al menos otra persona (o elegí "Solo yo").'));
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) return setError(t('Hay nombres repetidos.'));
    const { group, event } = createGroup({ name, emoji, currency, memberNames: names, meIndex: 0 }, { uid: session.uid, name: names[0] });
    await repo.addGroup({ ...group, required }, event);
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
        {solo && <p className="hint">{t('Para anotar tus propios gastos y ver en qué se te va la plata. Sin saldos ni deudas.')}</p>}
        <EmojiPicker value={emoji} onChange={setEmoji} />
        <label className="field">
          <span>{t('Nombre')}</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={solo ? t('Ej.: Mis gastos') : t('Ej.: Casa, Viaje a Roma…')} />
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
                placeholder={i === 0 ? t('Vos') : t('Persona {n}', { n: i + 1 })}
                onChange={(e) => {
                  const next = [...people];
                  next[i] = e.target.value;
                  if (i === next.length - 1 && e.target.value) next.push('');
                  setPeople(next);
                }}
              />
              {i === 0 && <span className="badge">{t('vos')}</span>}
            </div>
          ))}
        </div>
        <p className="hint">{t('Después podés invitarlos con un link para que carguen gastos desde su móvil o navegador.')}</p>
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
  return (
    <div className="emoji-pick">
      {EMOJIS.map((e) => (
        <button key={e} type="button" className={e === value ? 'on' : ''} onClick={() => onChange(e)}>
          {e}
        </button>
      ))}
    </div>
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
  const [error, setError] = useState('');
  const [inviting, setInviting] = useState(false);

  const save = async () => {
    const clean = members.map((m) => ({ ...m, name: m.name.trim() })).filter((m) => m.name);
    if (!name.trim()) return setError(t('El grupo necesita un nombre.'));
    if (!clean.length) return setError(t('El grupo necesita al menos una persona.'));
    if (new Set(clean.map((m) => m.name.toLowerCase())).size !== clean.length) return setError(t('Hay nombres repetidos.'));
    const r = editGroup(group, { name: name.trim(), emoji, members: clean, required }, actorFor(group, session.uid, session.name));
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
        <label className="field">
          <span>{t('Nombre')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field">
          <span>{t('Moneda')}</span>
          <div className="muted">{group.currency} ({t('no se puede cambiar con gastos cargados')})</div>
        </div>
        <h4 className="day">{t('Participantes')}</h4>
        <div className="card people">
          {members.map((m, i) => (
            <div key={m.id} className="person">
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
        <p className="hint">{t('Solo se puede quitar a quien no participa en ningún gasto.')}</p>
        <button className="btn ghost wide" onClick={() => setInviting(true)}>
          {t('Invitar con un link')}
        </button>
        {inviting && <InviteSheet group={group} onClose={() => setInviting(false)} />}
        <RequiredPicker value={required} onChange={setRequired} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary big wide" onClick={save}>
          {t('Guardar')}
        </button>
      </main>
    </>
  );
}
