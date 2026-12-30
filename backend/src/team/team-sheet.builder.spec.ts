import { MaintenancePayload } from '../maintenance-logs/log-item.interface';
import { TaskStatus } from '../tasks/task-status.enum';
import { TaskType } from '../tasks/task-type.enum';
import { Task } from '../tasks/task.entity';
import { buildTeamSheet } from './team-sheet.builder';

let seq = 0;
const task = (over: Partial<Task> & { clientName?: string } = {}): Task => {
  const id = `t${++seq}`;
  return {
    id, clientId: `c-${id}`, client: { name: over.clientName ?? 'ACME' }, type: TaskType.UPS_CONTROL,
    status: TaskStatus.DONE, expirationType: null, docGapCount: null, docGapStart: null, ...over,
  } as unknown as Task;
};
const build = (tasks: Task[], payloads: Record<string, unknown> = {}, reasons: Record<string, Partial<Task>> = {}, deviationTickets = 0) =>
  buildTeamSheet({
    tasks,
    payloads: new Map(Object.entries(payloads) as [string, MaintenancePayload][]),
    reasons: new Map(Object.entries(reasons).map(([k, r]) => [k, { docGapReason: r.docGapReason ?? null, notDoneReason: r.notDoneReason ?? null }])),
    deviationTickets,
  });

describe('buildTeamSheet', () => {
  describe('documentación', () => {
    it.each([
      [5, 3, TaskStatus.DONE, { docControls: 1, had: 1, notDocumented: 1, documented: 0, pendingItems: 3 }, { pending: 3, completed: 2 }],
      [2, 4, TaskStatus.ESCALATED, { docControls: 1, had: 1, notDocumented: 1, documented: 0, pendingItems: 4 }, { pending: 4, completed: 0 }],
      [null, 3, TaskStatus.DONE, { docControls: 1, had: 1, notDocumented: 1, unknownStart: 0 }, { pending: 3, completed: null }],
    ])('inicio %p, final %p, %s → había y no se documentó', (docGapStart, docGapCount, status, summary, item) => {
      const sheet = build([task({ docGapStart, docGapCount, status })]);
      expect(sheet.summary).toMatchObject(summary);
      expect(sheet.notDocumented[0]).toMatchObject(item);
    });

    it('inicio 5, final 0 → había y se documentó', () => {
      const sheet = build([task({ docGapStart: 5, docGapCount: 0 })]);
      expect(sheet.summary).toMatchObject({ docControls: 1, had: 1, documented: 1, notDocumented: 0 });
      expect(sheet.documented[0]).toMatchObject({ pending: 0, completed: 5, docCheck: null });
    });

    it('inicio 0, final 0 → control con ficha, no había', () => {
      expect(build([task({ docGapStart: 0, docGapCount: 0 })]).summary).toMatchObject({ docControls: 1, had: 0, unknownStart: 0 });
    });

    it('sin dato de inicio y nada pendiente → no se afirma que había', () => {
      expect(build([task({ docGapCount: 0 })]).summary).toMatchObject({ docControls: 1, had: 0, documented: 0, unknownStart: 1 });
    });

    it('tipo con ficha sin control al cerrar → sin verificar', () => {
      expect(build([task({ docGapStart: 4 })]).summary).toMatchObject({ docControls: 0, had: 0, unverified: 1 });
    });

    it.each([TaskType.WINDOWS_DOMAIN_MAINTENANCE, TaskType.AV_CONTROL, TaskType.SITE_VISIT])('%s no lleva ficha', (type) => {
      expect(build([task({ type })]).summary).toMatchObject({ docControls: 0, unverified: 0, closed: 1 });
    });

    it.each([TaskStatus.PENDING, TaskStatus.IN_PROGRESS, TaskStatus.NOT_DONE])('%s no entra en documentación', (status) => {
      expect(build([task({ status, docGapStart: 5, docGapCount: 5 })]).summary)
        .toMatchObject({ docControls: 0, had: 0, pendingItems: 0, unverified: 0 });
    });

    it('lleva el motivo y el detalle guardado', () => {
      const t = task({ docGapStart: 1, docGapCount: 1 });
      const docCheck = [{ name: 'UPS-01', missing: ['mac'] }];
      const sheet = build([t], { [t.id]: { type: 'UPS_CONTROL', docCheck } }, { [t.id]: { docGapReason: 'Equipo apagado' } });
      expect(sheet.notDocumented[0]).toMatchObject({ taskId: t.id, clientName: 'ACME', reason: 'Equipo apagado', docCheck });
    });
  });

  it('cierre: hechas sobre el total, no realizadas y abiertas', () => {
    const nd = task({ status: TaskStatus.NOT_DONE, type: TaskType.SITE_VISIT });
    const sheet = build(
      [task(), task({ status: TaskStatus.ESCALATED }), nd, task({ status: TaskStatus.PENDING }), task({ status: TaskStatus.IN_PROGRESS })],
      {}, { [nd.id]: { notDoneReason: 'El cliente canceló' } }, 4,
    );
    expect(sheet.summary).toMatchObject({ total: 5, closed: 2, notDone: 1, open: 2, deviationTickets: 4 });
    expect(sheet.notDone).toEqual([expect.objectContaining({ taskId: nd.id, reason: 'El cliente canceló' })]);
  });

  it('sin controlar: servidores, hosts Windows y BMC con su motivo, solo de tareas cerradas', () => {
    const win = task({ type: TaskType.WINDOWS_DOMAIN_MAINTENANCE });
    const srv = task({ type: TaskType.SERVER_HOST_MAINTENANCE });
    const open = task({ type: TaskType.WINDOWS_DOMAIN_MAINTENANCE, status: TaskStatus.IN_PROGRESS });
    const winPayload = {
      type: 'WINDOWS_DOMAIN_MAINTENANCE',
      windows: { servers: [{ serverName: 'DC-02', notChecked: true, notCheckedReason: 'Sin RDP' }, { serverName: 'OK' }], domainControllers: [] },
    };
    const sheet = build([win, srv, open], {
      [win.id]: winPayload,
      [open.id]: winPayload,
      [srv.id]: {
        type: 'SERVER_HOST_MAINTENANCE', esxiHosts: [],
        windowsHosts: [{ serverName: 'HV-01', notChecked: true }],
        bmc: [{ hostName: 'SRV-ERP', notChecked: true, notCheckedReason: 'Credencial vencida' }, { hostName: 'SRV-2', alertStatus: 'ok' }],
      },
    });
    expect(sheet.unchecked.map((u) => [u.equipment, u.reason])).toEqual([
      ['DC-02', 'Sin RDP'], ['HV-01', null], ['BMC de SRV-ERP', 'Credencial vencida'],
    ]);
    expect(sheet.summary.unchecked).toBe(3);
  });

  it('ordena por cliente', () => {
    const sheet = build(['Zeta', 'Ágora', 'Beta'].map((clientName) => task({ clientName, docGapStart: 1, docGapCount: 1 })));
    expect(sheet.notDocumented.map((d) => d.clientName)).toEqual(['Ágora', 'Beta', 'Zeta']);
  });

  it('una tarea cerrada sin log o con un payload viejo no rompe', () => {
    const t = task({ type: TaskType.WINDOWS_DOMAIN_MAINTENANCE });
    expect(build([t], { [t.id]: { type: 'WINDOWS_DOMAIN_MAINTENANCE' } }).unchecked).toEqual([]);
    expect(build([task({ docGapStart: 1, docGapCount: 1 })]).notDocumented[0].docCheck).toBeNull();
  });

  it('sin tareas → todo en cero', () => {
    const sheet = build([]);
    expect(new Set(Object.values(sheet.summary))).toEqual(new Set([0]));
    expect([sheet.notDocumented, sheet.documented, sheet.unchecked, sheet.notDone]).toEqual([[], [], [], []]);
  });
});
