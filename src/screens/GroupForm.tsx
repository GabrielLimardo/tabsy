import { useState } from 'react';
import { actorFor, createGroup, editGroup, newId } from '../data/ops';
import { go, inviteUrl } from '../app/router';
import { useExpenses, useGroup, useSession, useStore } from '../app/store';
import type { Group, Member } from '../domain/types';
import { Loading, TopBar, copyText, toast } from '../ui/ui';

const EMOJIS = ['🏠', '✈️', '🏖️', '🍻', '🎉', '🚗', '🏔️', '🎟️', '💼', '❤️', '👨‍👩‍👧', '🎓'];
const CURRENCIES = ['EUR', 'USD', 'ARS', 'GBP', 'MXN', 'CLP', 'COP', 'BRL'];

export function NewGroup() {
  const { repo } = useStore();
  const session = useSession();
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🏠');
  const [currency, setCurrency] = useState('EUR');
  const [people, setPeople] = useState<string[]>([session.name, '']);
  const [error, setError] = useState('');

  const save = async () => {
    const names = people.map((p) => p.trim()).filter(Boolean);
    if (!name.trim()) return setError('Ponele un nombre al grupo.');
    if (names.length < 2) return setError('Agregá al menos otra persona.');
    if (new Set(names.map((n) => n.toLowerCase())).size !== names.length) return setError('Hay nombres repetidos.');
    const { group, event } = createGroup({ name, emoji, currency, memberNames: names, meIndex: 0 }, { uid: session.uid, name: names[0] });
    await repo.addGroup(group, event);
    go(`/g/${group.id}`, true);
  };

  return (
    <>
      <TopBar onBack="/" title="Nuevo grupo" />
      <main className="page form">
        <EmojiPicker value={emoji} onChange={setEmoji} />
        <label className="field">
          <span>Nombre</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: Casa, Viaje a Roma…" />
        </label>
        <label className="field">
          <span>Moneda</span>
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <h4 className="day">Participantes</h4>
        <div className="card people">
          {people.map((p, i) => (
            <div key={i} className="person">
              <input
                className="grow"
                value={p}
                placeholder={i === 0 ? 'Vos' : `Persona ${i + 1}`}
                onChange={(e) => {
                  const next = [...people];
                  next[i] = e.target.value;
                  if (i === next.length - 1 && e.target.value) next.push('');
                  setPeople(next);
                }}
              />
              {i === 0 && <span className="badge">vos</span>}
            </div>
          ))}
        </div>
        <p className="hint">Después podés invitarlos con un link para que carguen gastos desde su móvil o navegador.</p>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big wide" onClick={save}>
          Crear grupo
        </button>
      </main>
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
  const [error, setError] = useState('');

  const save = async () => {
    const clean = members.map((m) => ({ ...m, name: m.name.trim() })).filter((m) => m.name);
    if (!name.trim()) return setError('El grupo necesita un nombre.');
    if (new Set(clean.map((m) => m.name.toLowerCase())).size !== clean.length) return setError('Hay nombres repetidos.');
    const r = editGroup(group, { name: name.trim(), emoji, members: clean }, actorFor(group, session.uid, session.name));
    if (r) await repo.patchGroup(group.id, r.groupPatch, r.event);
    toast(r ? 'Grupo actualizado' : 'No había cambios');
    go(`/g/${group.id}`, true);
  };

  const linkedName = (memberId: string) => (Object.values(group.links).includes(memberId) ? 'con cuenta' : '');

  return (
    <>
      <TopBar onBack={`/g/${group.id}`} title="Editar grupo" />
      <main className="page form">
        <EmojiPicker value={emoji} onChange={setEmoji} />
        <label className="field">
          <span>Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field">
          <span>Moneda</span>
          <div className="muted">{group.currency} (no se puede cambiar con gastos cargados)</div>
        </div>
        <h4 className="day">Participantes</h4>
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
                <button className="icon-btn" aria-label={`Quitar a ${m.name}`} onClick={() => setMembers(members.filter((x) => x.id !== m.id))}>
                  ✕
                </button>
              )}
            </div>
          ))}
          <button className="link-btn" onClick={() => setMembers([...members, { id: newId(8), name: '' }])}>
            + Agregar participante
          </button>
        </div>
        <p className="hint">Solo se puede quitar a quien no participa en ningún gasto.</p>
        <button className="btn ghost wide" onClick={() => copyText(inviteUrl(group.id), 'Link de invitación copiado')}>
          Copiar link de invitación
        </button>
        {error && <p className="error">{error}</p>}
        <button className="btn primary big wide" onClick={save}>
          Guardar
        </button>
      </main>
    </>
  );
}
