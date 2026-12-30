import { TicketLogItem } from '../../core/models/ticket-log.models';
import { groupTicketsByDay, ticketOpenerLabel, ticketSourceLabel } from './ticket-log-labels';

describe('ticket-log-labels', () => {
  it('ticketSourceLabel traduce cada origen', () => {
    expect(ticketSourceLabel('TASK')).toBe('Tarea');
    expect(ticketSourceLabel('CYCLE')).toBe('Ciclo');
    expect(ticketSourceLabel('DEVIATION')).toBe('Desvío');
    expect(ticketSourceLabel('BACKUP')).toBe('Backups');
    expect(ticketSourceLabel('NETWORK')).toBe('Red');
    expect(ticketSourceLabel('EXPIRATION')).toBe('Vencimientos');
    expect(ticketSourceLabel('PRTG')).toBe('PRTG');
  });

  const item = (over: Partial<TicketLogItem>): TicketLogItem => ({
    id: 'x', createdAt: '2026-12-16T11:42:00.000Z', odooTicketId: 1, source: 'TASK', trigger: 'MANUAL',
    userId: 'u', userName: 'Valen', clientId: 'c', clientName: 'Acme', title: 't', sourceRef: null, ...over,
  });

  it('ticketOpenerLabel: usuario, Automático o Sin dato (historial)', () => {
    expect(ticketOpenerLabel(item({}))).toBe('Valen');
    expect(ticketOpenerLabel(item({ trigger: 'AUTO', userId: null, userName: null }))).toBe('Automático');
    expect(ticketOpenerLabel(item({ trigger: null, userId: null, userName: null }))).toBe('Sin dato');
  });

  describe('groupTicketsByDay', () => {
    const now = new Date(2026, 11, 16, 15, 0);

    it('agrupa por día local respetando el orden y rotula Hoy / Ayer / fecha', () => {
      const items = [
        item({ id: 'a', createdAt: new Date(2026, 11, 16, 11, 42).toISOString() }),
        item({ id: 'b', createdAt: new Date(2026, 11, 16, 8, 0).toISOString() }),
        item({ id: 'c', createdAt: new Date(2026, 11, 15, 16, 5).toISOString() }),
        item({ id: 'd', createdAt: new Date(2026, 11, 14, 8, 0).toISOString() }),
      ];

      const days = groupTicketsByDay(items, now);

      expect(days.map(d => d.label)).toEqual(['Hoy', 'Ayer', 'lun 14/12']);
      expect(days.map(d => d.date)).toEqual(['mié 16/12', 'mar 15/12', '']);
      expect(days.map(d => d.items.map(i => i.id))).toEqual([['a', 'b'], ['c'], ['d']]);
    });

    it('sin items → sin grupos', () => {
      expect(groupTicketsByDay([], now)).toEqual([]);
    });
  });
});
