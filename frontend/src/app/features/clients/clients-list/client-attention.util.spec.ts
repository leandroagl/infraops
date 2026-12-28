import { MonitoringItem } from '../../../core/models/monitoring.models';
import { Task } from '../../../core/models/task.models';
import { buildAttention, cycleTasks } from './client-attention.util';

const task = (o: Partial<Task>): Task => ({
  id: 't', clientId: 'c1', technicianId: null, type: 'UPS_CONTROL', status: 'PENDING', scheduledDate: '2026-12-01',
  completedDate: null, odooTicketId: null, expirationType: null, createdAt: '2026-12-01', ...o,
} as Task);
const item = (o: Partial<MonitoringItem>): MonitoringItem => ({
  id: 'i', source: 'BACKUP', signalKey: 's', provider: 'Veeam', severity: 'CRIT', clientId: 'c1', clientName: 'ACME',
  title: '', subtitle: '', count: 1, since: null, odooTicketId: null,
  detail: { kind: 'BACKUP', jobs: [], affectedJobIds: [], lastReadAt: '' }, ...o,
});

describe('client-attention.util', () => {
  it('cycleTasks saca los vencimientos', () => {
    expect(cycleTasks([task({ id: 'a' }), task({ id: 'b', type: 'EXPIRATION_CONTROL' })]).map(t => t.id)).toEqual(['a']);
  });

  it('cuenta pendientes y en curso, no las cerradas ni los vencimientos', () => {
    const tasks = [
      task({}), task({ status: 'IN_PROGRESS' }), task({ status: 'DONE' }), task({ status: 'NOT_DONE' }),
      task({ status: 'ESCALATED' }), task({ type: 'EXPIRATION_CONTROL' }),
    ];
    expect(buildAttention('c1', tasks, [], true)).toEqual({ crit: 0, pending: 2, complete: true });
  });

  it('cuenta solo los críticos del cliente', () => {
    const items = [item({}), item({ severity: 'WARN' }), item({ severity: 'UPCOMING' }), item({ clientId: 'c2' })];
    expect(buildAttention('c1', [], items, true).crit).toBe(1);
  });

  it('PRTG silenciado, reconocido o con ticket cerrado no cuenta como crítico (igual que los KPIs de Monitoreo)', () => {
    const prtg = (o: object) => item({ source: 'PRTG', detail: { kind: 'PRTG', state: 'ACTIVE', muted: false, acknowledged: false, ...o } as MonitoringItem['detail'] });
    const items = [prtg({}), prtg({ muted: true }), prtg({ acknowledged: true }), prtg({ state: 'TICKET_CLOSED' })];
    expect(buildAttention('c1', [], items, true).crit).toBe(1);
  });

  it('sin tareas o sin Monitoreo completo no se puede afirmar que está al día', () => {
    expect(buildAttention('c1', null, [], true).complete).toBeFalse();
    expect(buildAttention('c1', [], [], false).complete).toBeFalse();
  });
});
