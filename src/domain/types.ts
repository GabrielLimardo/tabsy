/** Todos los importes se guardan en céntimos (enteros) para no arrastrar errores de coma flotante. */
export type Cents = number;

export interface Member {
  id: string;
  name: string;
}

export interface Group {
  id: string;
  name: string;
  emoji: string;
  currency: string; // ISO 4217, p. ej. "EUR"
  members: Member[];
  /** uid de cuenta → id de miembro ("quién soy yo" en este grupo). */
  links: Record<string, string>;
  /** uids con acceso al grupo (para las reglas de Firestore). El primero es quien creó el grupo. */
  memberUids: string[];
  /** uid → código de invitación con el que entró (lo exigen las reglas de Firestore). */
  joinedVia?: Record<string, string>;
  createdAt: number;
  updatedAt: number;
  lastActivity?: ActivitySummary;
  archived?: boolean;
  /** Qué hay que completar sí o sí al cargar un gasto (si falta, vale DEFAULT_REQUIRED). */
  required?: RequiredFields;
}

/**
 * Link de invitación. Sirve para `maxUses` dispositivos: 1 normalmente; más si quien creó el grupo
 * lo habilita (p. ej. una pareja que cuenta como una sola persona, o alguien con dos celulares).
 * Mientras no se agoten los usos, sigue andando.
 */
export interface Invite {
  /** Código secreto que va en el link. */
  id: string;
  groupId: string;
  createdBy: string;
  createdAt: number;
  maxUses: number;
  /** uids que ya entraron con este link. */
  usedBy: string[];
}

export interface RequiredFields {
  title: boolean;
  category: boolean;
  note: boolean;
}

/** Tope de dispositivos por link. */
export const MAX_INVITE_USES = 10;

export const DEFAULT_REQUIRED: RequiredFields = { title: true, category: false, note: false };

export type ExpenseKind = 'expense' | 'income' | 'transfer';
export type SplitMode = 'equal' | 'shares' | 'amounts' | 'percent';

export interface Expense {
  id: string;
  groupId: string;
  kind: ExpenseKind;
  title: string;
  category: string; // emoji
  amount: Cents;
  date: string; // YYYY-MM-DD
  /** Quién pagó y cuánto. Suma = amount. */
  payers: Record<string, Cents>;
  splitMode: SplitMode;
  /**
   * Peso de cada participante según splitMode:
   * equal → 1 (presente) · shares → partes · amounts → céntimos · percent → porcentaje × 100 (basis points).
   */
  split: Record<string, number>;
  note?: string;
  createdBy: Actor;
  createdAt: number;
  updatedBy: Actor;
  updatedAt: number;
  deleted?: boolean;
}

/** Quién hizo un cambio: nombre visible y uid (si hay cuenta). */
export interface Actor {
  uid: string;
  name: string;
}

export interface FieldChange {
  field: string;
  label: string;
  before: string;
  after: string;
}

export type ActivityType =
  | 'expense.created'
  | 'expense.updated'
  | 'expense.deleted'
  | 'expense.restored'
  | 'group.created'
  | 'group.updated'
  | 'member.joined';

export interface ActivityEvent {
  id: string;
  groupId: string;
  type: ActivityType;
  actor: Actor;
  at: number;
  expenseId?: string;
  title: string;
  amount?: Cents;
  changes?: FieldChange[];
}

export type ActivitySummary = Pick<ActivityEvent, 'type' | 'actor' | 'at' | 'title'>;

export interface Transfer {
  from: string;
  to: string;
  amount: Cents;
}
