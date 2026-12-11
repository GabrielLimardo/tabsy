/** Todos los importes se guardan en céntimos (enteros) para no arrastrar errores de coma flotante. */
export type Cents = number;

export interface Member {
  id: string;
  name: string;
  /** Avatar propio: un emoji o una foto chiquita (data: URL JPEG de ~96 px). Si no hay, van las iniciales. */
  emoji?: string;
  photo?: string;
  /** Alias o cuenta para que le paguen (CBU/alias, Bizum, IBAN…). Se muestra con un botón "Copiar". */
  payAlias?: string;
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
  /**
   * Cuentas que aceptaron borrar el grupo entero. Mientras falte alguna, el grupo queda archivado
   * esperando; cuando están todas las de `memberUids`, se borra de verdad.
   */
  deleteVotes?: string[];
  /** Qué hay que completar sí o sí al cargar un gasto (si falta, vale DEFAULT_REQUIRED). */
  required?: RequiredFields;
  /** Categorías propias del grupo (además de las de siempre). */
  categories?: CustomCategory[];
  /** Quién puede deshacer cambios desde Actividad (lo decide quien creó el grupo). Si falta: todos. */
  undo?: UndoMode;
  /** Color del grupo (de GROUP_COLORS). Sin color: el de siempre. */
  color?: string;
  /** Gastos fijos que se cargan solos cada mes (alquiler, Netflix…). */
  recurring?: RecurringExpense[];
  /** Presupuesto total del viaje/grupo, en céntimos (opcional). */
  budget?: Cents;
  /** Presupuesto mensual por categoría (emoji → céntimos). Avisa al acercarse o pasarse. */
  categoryBudgets?: Record<string, Cents>;
}

/** Colores que se pueden elegir para un grupo. */
export const GROUP_COLORS = ['#5b8cff', '#35d39a', '#ff8a5b', '#c77dff', '#ffd166', '#4cc9f0', '#f72585', '#90be6d'];

/** Lo que se copia de un gasto fijo a cada gasto que se genera. */
export type RecurringTemplate = Pick<Expense, 'kind' | 'title' | 'category' | 'amount' | 'payers' | 'splitMode' | 'split'> &
  Partial<Pick<Expense, 'note' | 'currency' | 'originalAmount' | 'rate'>>;

/** Cada cuánto se repite un gasto fijo. Sin `every` (los gastos fijos de antes) = cada mes. */
export type RepeatEvery = 'week' | 'month' | 'year';

export interface RecurringExpense {
  id: string;
  /** Día del mes en que se carga (1–28, así existe en todos los meses). */
  day: number;
  /** Último mes ya cargado (YYYY-MM). En los semanales, el mes de `lastDate`. */
  lastMonth: string;
  /** Cada cuánto: semana, mes o año (falta = mes). */
  every?: RepeatEvery;
  /** Cada cuántas semanas/meses/años (falta = 1). */
  interval?: number;
  /** Solo semanales: último día ya cargado (YYYY-MM-DD). */
  lastDate?: string;
  template: RecurringTemplate;
  createdBy: Actor;
}

export interface CustomCategory {
  emoji: string;
  name: string;
}

export type UndoMode = 'all' | 'owner' | 'off';

/**
 * Link de invitación: uno por grupo alcanza y se le pasa a todos. Quien lo abre entra y elige
 * de la lista quién es. El código de 24 caracteres del link es el secreto: no hay PIN ni tope de usos,
 * así que un link filtrado deja entrar a cualquiera (se puede anular borrando el documento).
 */
export interface Invite {
  /** Código secreto que va en el link. */
  id: string;
  groupId: string;
  createdBy: string;
  createdAt: number;
  /** uids que ya entraron con este link (para saber quién vino de dónde; no es un tope). */
  usedBy: string[];
}

export interface RequiredFields {
  title: boolean;
  category: boolean;
  note: boolean;
}

/** Tope de dispositivos por link. */

export const DEFAULT_REQUIRED: RequiredFields = { title: true, category: false, note: false };

export type ExpenseKind = 'expense' | 'income' | 'transfer';
export type SplitMode = 'equal' | 'shares' | 'days' | 'amounts' | 'percent';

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
   * equal → 1 (presente) · shares → partes · days → días que estuvo (alquiler de un viaje: paga cada uno según los días) · amounts → céntimos · percent → porcentaje × 100 (basis points).
   */
  split: Record<string, number>;
  note?: string;
  /**
   * Si se pagó en otra moneda: lo que figura en el ticket y a cuánto se cambió.
   * `amount` siempre queda en la moneda del grupo (amount ≈ originalAmount × rate).
   */
  currency?: string;
  originalAmount?: Cents;
  /** Unidades de la moneda del grupo por 1 unidad de `currency`. */
  rate?: number;
  /** Productos del ticket y entre quiénes se reparte cada uno (importes en la moneda del gasto). */
  items?: ReceiptItem[];
  /** Comprobante (foto o archivo), guardado aparte para no cargarlo con la lista de gastos. */
  receipt?: Attachment;
  createdBy: Actor;
  createdAt: number;
  updatedBy: Actor;
  updatedAt: number;
  deleted?: boolean;
}

export interface ReceiptItem {
  name: string;
  amount: Cents;
  /** ids de miembro; vacío = todos. */
  who: string[];
}

export interface Attachment {
  id: string;
  name: string;
  /** MIME: image/jpeg, application/pdf… */
  type: string;
  size: number;
}

/** Contenido del comprobante (doc aparte: groups/{g}/files/{id}). */
export interface StoredFile extends Attachment {
  groupId: string;
  /** data: URL (base64). Las fotos se comprimen antes, para no pasar de ~300 KB. */
  data: string;
  createdBy: string;
  createdAt: number;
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
  | 'expense.commented'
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
  /** En una edición: cómo estaba el gasto antes (para poder deshacerla). */
  before?: Record<string, unknown>;
  /** En un comentario: el texto (hasta COMMENT_MAX caracteres). */
  comment?: string;
}

/** Largo máximo de un comentario (lo mismo exigen las reglas de Firestore). */
export const COMMENT_MAX = 1000;

export type ActivitySummary = Pick<ActivityEvent, 'type' | 'actor' | 'at' | 'title'>;

export interface Transfer {
  from: string;
  to: string;
  amount: Cents;
}

/**
 * Pasar la cuenta a otro móvil: el móvil viejo crea un link de invitación por grupo y lo junta acá,
 * con el nombre que ocupa en cada uno. El móvil nuevo entra con esos links y se sienta en el mismo nombre.
 * El código (24 caracteres) es el secreto y vence en `expiresAt` (30 minutos).
 */
export interface AccountTransfer {
  id: string;
  createdBy: string;
  createdAt: number;
  expiresAt: number;
  /** Nombre de perfil de quien lo creó (el móvil nuevo lo toma). */
  name: string;
  seats: TransferSeat[];
  /** Código de Tabsy+ del móvil viejo: el nuevo lo canjea también (si quedan instalaciones libres). */
  plusCode?: string;
}

export interface TransferSeat {
  groupId: string;
  inviteId: string;
  memberId: string;
  groupName: string;
  emoji: string;
}

/**
 * Copia automática (Tabsy+), guardada en backups/{código de Tabsy+}: con el mismo código, una instalación
 * nueva vuelve a entrar a los mismos grupos (con links de invitación) y, si alguno ya no existe,
 * lo recrea desde `data` (la copia en JSON, sin comprobantes).
 */
export interface AutoBackup {
  at: number;
  by: string;
  name: string;
  seats: TransferSeat[];
  /** Backup en JSON; se omite si pasa del tope de tamaño. */
  data?: string;
}

/**
 * Recordatorio programado (Tabsy+), en reminders/{id}. Lo manda el Worker de avisos cuando llega `at`
 * (y lo reprograma si se repite). `target`: "me" = solo a mí; "group" = al resto del grupo.
 */
export interface Reminder {
  id: string;
  uid: string;
  groupId: string;
  at: number;
  every: 'once' | 'week' | 'month';
  target: 'me' | 'group';
  note?: string;
  createdAt: number;
}

export const REMINDER_NOTE_MAX = 200;
