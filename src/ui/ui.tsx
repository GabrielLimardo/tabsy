import { isNative, nativeShare } from '../app/native';
import { useEffect, useState, type ReactNode } from 'react';
import { back, go } from '../app/router';
import { formatMoney } from '../domain/money';
import type { Cents } from '../domain/types';
import { t } from '../i18n/i18n';

export function TopBar({ title, onBack, actions }: { title?: ReactNode; onBack?: string | true; actions?: ReactNode }) {
  return (
    <header className="topbar">
      {onBack ? (
        <button className="icon-btn" aria-label={t('Volver')} onClick={() => (onBack === true ? back() : go(onBack))}>
          ←
        </button>
      ) : (
        <span className="brand">
          <img src="/icon.svg" alt="" width={26} height={26} />
          {!title && ' Cuentas Claras'}
        </span>
      )}
      {title && <h1 className="topbar-title">{title}</h1>}
      <div className="topbar-actions">{actions}</div>
    </header>
  );
}

const PALETTE = ['#5b8cff', '#35d39a', '#ff8a5b', '#c77dff', '#ffd166', '#4cc9f0', '#f72585', '#90be6d'];

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <span className="avatar" style={{ width: size, height: size, background: PALETTE[h % PALETTE.length], fontSize: size * 0.4 }}>
      {initials || '?'}
    </span>
  );
}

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
    window.prompt(t('Copiá el texto:'), text);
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
