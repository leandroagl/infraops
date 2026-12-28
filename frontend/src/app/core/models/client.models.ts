export interface Client {
  id: string;
  name: string;
  primaryAddress: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface ClientSubscriptionHours {
  clientId: string;
  contracted: number;
  delivered: number;
  available: number;
}

export interface ClientWithHours extends Client {
  hours?: ClientSubscriptionHours;
}

export interface ClientService {
  name: string;
  active: boolean;
}

export interface ClientActiveServices {
  clientId: string;
  services: ClientService[];
}

export interface ClientWithHoursAndServices extends ClientWithHours {
  activeServices?: ClientActiveServices;
}

/** Calidad de consumo: mayor consumo = mejor. Distinto de la zona de filtrado. */
export type HoursBarState = 'ok' | 'warn' | 'crit';

export function hoursBarState(pct: number): HoursBarState {
  if (pct > 100) return 'warn';   // excedente
  if (pct >= 50)  return 'ok';    // buen consumo
  if (pct >= 15)  return 'warn';  // consumo bajo
  return 'crit';                   // consumo crítico (<15%)
}

/** Zona de consumo de horas: color y texto de badge, barra, % y KPIs en Clientes. */
export type HoursZone = 'crit' | 'low' | 'ok' | 'warn';

/** Hasta este día del mes, 0 h todavía es normal. */
const NO_USAGE_GRACE_DAYS = 10;
/** Por debajo de esta fracción de lo esperado al día, el uso es bajo. */
const LOW_USAGE_RATIO = 0.6;

/** Compara lo usado con lo esperado al día del mes (contratadas × día / días); un mes cerrado espera el 100 %. */
export function hoursZone(
  hours: Pick<ClientSubscriptionHours, 'contracted' | 'delivered'>,
  period: { year: number; month: number },
  today: Date,
): HoursZone {
  if (hours.delivered > hours.contracted) return 'warn';
  const daysInMonth = new Date(period.year, period.month, 0).getDate();
  const isCurrent = period.year === today.getFullYear() && period.month === today.getMonth() + 1;
  const day = isCurrent ? today.getDate() : daysInMonth;
  if (hours.delivered <= 0) return day > NO_USAGE_GRACE_DAYS ? 'crit' : 'ok';
  const expected = (hours.contracted * day) / daysInMonth;
  // Tolerancia: 60 % exacto no puede caer en "bajo" por redondeo de punto flotante.
  return hours.delivered < expected * LOW_USAGE_RATIO - 1e-9 ? 'low' : 'ok';
}

/** Ticket de Odoo del cliente (lectura en vivo, `GET /clients/:id/odoo-tickets`). */
export interface ClientTicket {
  id: number;
  name: string;
  assignee: string | null;
  stage: string;
  /** null = Soporte; nombre del equipo para el resto (ej. Laboratorio). */
  team: string | null;
  createdAt: string;
  closedAt: string | null;
  slaOverdue: boolean;
  hoursSpent: number;
}

export interface ClientTickets {
  /** false = el cliente no tiene partner de Odoo asociado. */
  linked: boolean;
  open: ClientTicket[];
  closed: ClientTicket[];
  closedTotal: number;
}
