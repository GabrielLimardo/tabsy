import { isNative, nativeShare } from '../app/native';
import { useEffect, useState, type ReactNode } from 'react';
import { back, go } from '../app/router';
import { formatMoney } from '../domain/money';
import type { Cents, Group, Member } from '../domain/types';
import { t } from '../i18n/i18n';

export function TopBar({ title, onBack, actions }: { title?: ReactNode; onBack?: string | true; actions?: ReactNode }) {
  return (
    <header className="topbar">
      {onBack ? (
        <button className="round-btn" aria-label={t('Volver')} onClick={() => (onBack === true ? back() : go(onBack))}>
          <BackIcon />
        </button>
      ) : (
        <span className="brand">
          <img src="/icon.svg" alt="" width={26} height={26} />
          {!title && ' Tabsy'}
        </span>
      )}
      {title && <h1 className="topbar-title">{title}</h1>}
      <div className="topbar-actions">{actions}</div>
    </header>
  );
}

/** Íconos de trazo propio (livianos, sin librería): se ven iguales en Android, iPhone y la web. */
export function SearchIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </svg>
  );
}

export function BackIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}

export function MoreIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="2.3" />
      <circle cx="12" cy="12" r="2.3" />
      <circle cx="19" cy="12" r="2.3" />
    </svg>
  );
}

const PALETTE = ['#5b8cff', '#35d39a', '#ff8a5b', '#c77dff', '#ffd166', '#4cc9f0', '#f72585', '#90be6d'];

export function Avatar({ name, size = 36, emoji, photo }: { name: string; size?: number; emoji?: string; photo?: string }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  if (photo) return <img className="avatar" src={photo} alt="" style={{ width: size, height: size, objectFit: 'cover' }} />;
  return (
    <span className="avatar" style={{ width: size, height: size, background: PALETTE[h % PALETTE.length], fontSize: size * (emoji ? 0.55 : 0.4) }}>
      {emoji || initials || '?'}
    </span>
  );
}

/** Avatar de un participante con su emoji o foto, si eligió uno. */
export function MemberAvatar({ member, name, size }: { member?: Member; name: string; size?: number }) {
  return <Avatar name={member?.name ?? name} emoji={member?.emoji} photo={member?.photo} size={size} />;
}

/** Participante de un grupo a partir de una cuenta (uid), para mostrar su avatar en la actividad. */
export const memberOfUid = (group: Group | undefined, uid: string) => group?.members.find((m) => m.id === group.links[uid]);

export function Money({ cents, currency, signed, tone }: { cents: Cents; currency: string; signed?: boolean; tone?: boolean }) {
  const cls = tone ? (cents > 0 ? 'pos' : cents < 0 ? 'neg' : 'muted') : '';
  return <span className={`money ${cls}`}>{formatMoney(cents, currency, signed)}</span>;
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="tablist">
      {options.map(([v, label]) => (
        <button key={v} role="tab" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Loading() {
  return <div className="loading" aria-busy="true" />;
}

export function BottomNav({ active }: { active: 'groups' | 'activity' | 'profile' }) {
  const items: [typeof active, string, string, string][] = [
    ['groups', '/', '◎', t('Grupos')],
    ['activity', '/activity', '⟳', t('Actividad')],
    ['profile', '/profile', '☺', t('Perfil')],
  ];
  return (
    <nav className="bottomnav">
      {items.map(([k, to, icon, label]) => (
        <a key={k} href={'#' + to} className={k === active ? 'on' : ''}>
          <span className="bn-icon">{icon}</span>
          {label}
        </a>
      ))}
    </nav>
  );
}

/** Festejo de pantalla completa (confeti de emojis), p. ej. al quedar todos a mano. */
let pushCelebration: ((text: string) => void) | null = null;
export function celebrate(text: string) {
  pushCelebration?.(text);
}

export function CelebrationHost() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    pushCelebration = setText;
    return () => {
      pushCelebration = null;
    };
  }, []);
  useEffect(() => {
    if (!text) return;
    navigator.vibrate?.(60);
    const t = setTimeout(() => setText(null), 2600);
    return () => clearTimeout(t);
  }, [text]);
  if (!text) return null;
  const bits = ['🎉', '✨', '💸', '🥳', '🎊'];
  return (
    <div className="celebrate" role="status" onClick={() => setText(null)}>
      {Array.from({ length: 28 }, (_, i) => (
        <span key={i} className="confetti" style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.09}s`, fontSize: `${18 + (i % 4) * 6}px` }}>
          {bits[i % bits.length]}
        </span>
      ))}
      <div className="celebrate-card">{text}</div>
    </div>
  );
}

/** Aviso flotante breve, con acción opcional (p. ej. "Deshacer"). */
let pushToast: ((t: ToastMsg) => void) | null = null;
interface ToastMsg {
  text: string;
  action?: { label: string; run: () => void };
}

export function toast(text: string, action?: ToastMsg['action']) {
  pushToast?.({ text, action });
}

export function ToastHost() {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  useEffect(() => {
    pushToast = setMsg;
    return () => {
      pushToast = null;
    };
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.action ? 6000 : 2800);
    return () => clearTimeout(t);
  }, [msg]);
  if (!msg) return null;
  return (
    <div className="toast" role="status">
      <span>{msg.text}</span>
      {msg.action && (
        <button
          onClick={() => {
            msg.action!.run();
            setMsg(null);
          }}
        >
          {msg.action.label}
        </button>
      )}
    </div>
  );
}

export async function copyText(text: string, okMsg = t('Copiado')) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    window.prompt(t('Copia el texto:'), text);
  }
}

export async function shareOrCopy(title: string, text: string, url?: string) {
  // En el APK el WebView no trae navigator.share: usamos la hoja nativa de Android.
  if (isNative()) {
    if (await nativeShare({ title, text, url })) return;
  } else if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch {
      /* cancelado: caemos a copiar */
    }
  }
  await copyText(url ? `${text}\n${url}` : text);
}

/**
 * Mandar un mensaje por WhatsApp. En el teléfono abre "Compartir" (WhatsApp aparece primero si se usa seguido);
 * en el navegador abre WhatsApp Web con el texto escrito.
 */
export async function shareWhatsApp(text: string) {
  if (isNative()) {
    if (await nativeShare({ text })) return;
  } else {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    return;
  }
  await copyText(text);
}
