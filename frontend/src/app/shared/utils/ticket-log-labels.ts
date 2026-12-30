import { TicketLogItem, TicketLogSource } from '../../core/models/ticket-log.models';

const SOURCE_LABELS: Record<TicketLogSource, string> = {
  TASK: 'Tarea',
  CYCLE: 'Ciclo',
  DEVIATION: 'Desvío',
  BACKUP: 'Backups',
  NETWORK: 'Red',
  EXPIRATION: 'Vencimientos',
  PRTG: 'PRTG',
};

export function ticketSourceLabel(s: TicketLogSource): string {
  return SOURCE_LABELS[s] ?? s;
}

/** Quién abrió el ticket: la persona, "Automático" (cron) o "Sin dato" (historial migrado). */
export function ticketOpenerLabel(item: TicketLogItem): string {
  if (item.userName) return item.userName;
  if (item.trigger === 'AUTO') return 'Automático';
  return 'Sin dato';
}

export interface TicketDayGroup {
  /** "Hoy", "Ayer" o "lun 14/12". */
  label: string;
  /** Fecha al lado de Hoy/Ayer ("mié 16/12"); vacía en el resto. */
  date: string;
  items: TicketLogItem[];
}

const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function shortDate(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${WEEKDAYS[d.getDay()]} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/** Agrupa una página de tickets (ya ordenada del más reciente) por día local. */
export function groupTicketsByDay(items: TicketLogItem[], now: Date = new Date()): TicketDayGroup[] {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const groups: TicketDayGroup[] = [];
  let currentKey = '';

  for (const item of items) {
    const d = new Date(item.createdAt);
    const key = dayKey(d);
    if (key !== currentKey) {
      currentKey = key;
      const relative = key === today ? 'Hoy' : key === yesterday ? 'Ayer' : null;
      groups.push({
        label: relative ?? shortDate(d),
        date: relative ? shortDate(d) : '',
        items: [],
      });
    }
    groups[groups.length - 1].items.push(item);
  }
  return groups;
}
