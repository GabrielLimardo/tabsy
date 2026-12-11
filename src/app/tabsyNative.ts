import { registerPlugin } from '@capacitor/core';
import type { Cents, Group } from '../domain/types';
import { formatMoney } from '../domain/money';
import { t } from '../i18n/i18n';
import { isNative } from './native';

/** Plugin propio del APK (android/app/src/main/java/app/tabsy/TabsyNativePlugin.java). */
interface TabsyNative {
  pinIcon(o: { variant: 'light' | 'night'; label: string }): Promise<{ requested: boolean }>;
  setWidget(o: { title: string; subtitle: string; lines: string[] }): Promise<void>;
}
const Native = registerPlugin<TabsyNative>('TabsyNative');

export const ALT_ICONS_AVAILABLE = isNative();

/** Tabsy+: agrega a la pantalla de inicio un acceso directo con el ícono alternativo. */
export async function pinAltIcon(variant: 'light' | 'night'): Promise<boolean> {
  if (!isNative()) return false;
  try {
    return (await Native.pinIcon({ variant, label: 'Tabsy' })).requested;
  } catch {
    return false;
  }
}

/** Texto del widget: el saldo total (por moneda) y los grupos con más saldo. */
export function widgetContent(groups: Group[], balances: Record<string, Cents | undefined>, plus: boolean): { title: string; subtitle: string; lines: string[] } {
  if (!plus) return { title: 'Tabsy', subtitle: t('Widget de Tabsy+'), lines: [t('Activa Tabsy+ en Perfil para ver aquí tu saldo.')] };
  const active = groups.filter((g) => !g.archived && g.members.length > 1 && balances[g.id] !== undefined);
  const byCur = new Map<string, Cents>();
  for (const g of active) byCur.set(g.currency, (byCur.get(g.currency) ?? 0) + (balances[g.id] ?? 0));
  const parts = [...byCur.entries()].filter(([, v]) => v !== 0);
  const subtitle = !parts.length
    ? t('Estás a mano ✓')
    : parts.map(([cur, v]) => (v > 0 ? t('Te deben {x}', { x: formatMoney(v, cur) }) : t('Debes {x}', { x: formatMoney(-v, cur) }))).join(' · ');
  const lines = active
    .filter((g) => balances[g.id])
    .sort((a, b) => Math.abs(balances[b.id] ?? 0) - Math.abs(balances[a.id] ?? 0))
    .slice(0, 3)
    .map((g) => `${g.emoji} ${g.name} · ${formatMoney(balances[g.id] ?? 0, g.currency, true)}`);
  return { title: 'Tabsy · ⭐ Plus', subtitle, lines };
}

let last = '';
/** Actualiza el widget (solo en el APK y solo si cambió algo). */
export function updateWidget(content: { title: string; subtitle: string; lines: string[] }) {
  if (!isNative()) return;
  const key = JSON.stringify(content);
  if (key === last) return;
  last = key;
  void Native.setWidget(content).catch(() => {
    last = '';
  });
}
