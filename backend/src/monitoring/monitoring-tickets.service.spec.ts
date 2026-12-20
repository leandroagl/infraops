import { MonitoringTicketsService } from './monitoring-tickets.service';
import { MonitoringTicket } from './entities/monitoring-ticket.entity';
import type { MonitoringItemDto } from './dto/monitoring-item.dto';

const makeItem = (id: string, overrides: Partial<MonitoringItemDto> = {}): MonitoringItemDto => ({
  id,
  source: 'BACKUP',
  signalKey: 'jobFailed',
  provider: 'Veeam',
  severity: 'CRIT',
  clientId: 'c1',
  clientName: 'Cliente',
  title: 't',
  subtitle: 's',
  count: 1,
  since: null,
  odooTicketId: null,
  detail: { kind: 'BACKUP', jobs: [], affectedJobIds: [], lastReadAt: '2026-12-08T00:00:00Z', sources: [] },
  ...overrides,
});

const makeRow = (itemId: string, odooTicketId: number, resolvedAt: Date | null = null): MonitoringTicket =>
  ({ id: `row-${itemId}`, itemId, clientId: 'c1', odooTicketId, createdAt: new Date(), resolvedAt }) as MonitoringTicket;

describe('MonitoringTicketsService', () => {
  let rows: MonitoringTicket[];
  let service: MonitoringTicketsService;
  const repo = {
    // Emula el filtro `resolvedAt: IsNull()`: solo devuelve filas abiertas.
    // Emula también `itemId: Like('PREFIX%')`.
    find: jest.fn(async (opts?: { where?: { itemId?: { value: string } } }) => {
      const like = opts?.where?.itemId?.value;
      const prefix = like?.replace(/%$/, '');
      return rows.filter((r) => r.resolvedAt === null && (prefix === undefined || r.itemId.startsWith(prefix)));
    }),
    findOne: jest.fn(async ({ where }: { where: { itemId: string } }) =>
      rows.find((r) => r.itemId === where.itemId && r.resolvedAt === null) ?? null),
    update: jest.fn(async () => undefined),
    save: jest.fn(async (r: Partial<MonitoringTicket>) => ({ id: 'new', createdAt: new Date(), resolvedAt: null, ...r })),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    rows = [];
    service = new MonitoringTicketsService(repo as never);
  });

  it('attachOpenTickets copia odooTicketId de la fila abierta con el mismo itemId', async () => {
    rows = [makeRow('BACKUP:c1:jobFailed', 777)];
    const input = [makeItem('BACKUP:c1:jobFailed'), makeItem('BACKUP:c2:jobFailed')];

    const result = await service.attachOpenTickets(input, true);

    expect(result[0].odooTicketId).toBe(777);
    expect(result[1].odooTicketId).toBeNull();
    expect(input[0].odooTicketId).toBeNull(); // no muta la entrada
    expect(result[0]).not.toBe(input[0]);
  });

  it('con readOk true, marca resolvedAt en las filas abiertas cuyo itemId ya no está en items', async () => {
    rows = [makeRow('BACKUP:c1:jobFailed', 1), makeRow('BACKUP:c9:jobFailed', 2)];

    await service.attachOpenTickets([makeItem('BACKUP:c1:jobFailed')], true);

    expect(repo.update).toHaveBeenCalledTimes(1);
    const [criteria, patch] = repo.update.mock.calls[0] as unknown as [unknown, { resolvedAt: Date }];
    expect(JSON.stringify(criteria)).toContain('row-BACKUP:c9:jobFailed');
    expect(JSON.stringify(criteria)).not.toContain('row-BACKUP:c1:jobFailed');
    expect(patch.resolvedAt).toBeInstanceOf(Date);
  });

  it('con onlyClientId solo resuelve filas de ese cliente (lectura de un solo cliente)', async () => {
    rows = [
      { ...makeRow('BACKUP:c1:backup.failed', 1), clientId: 'c1' } as MonitoringTicket,
      { ...makeRow('BACKUP:c2:backup.failed', 2), clientId: 'c2' } as MonitoringTicket,
    ];

    await service.attachOpenTickets([], true, new Set(), 'c1');

    expect(repo.update).toHaveBeenCalledTimes(1);
    const [criteria] = repo.update.mock.calls[0] as unknown as [unknown];
    expect(JSON.stringify(criteria)).toContain('row-BACKUP:c1:backup.failed');
    expect(JSON.stringify(criteria)).not.toContain('row-BACKUP:c2:backup.failed');
  });

  it('con readOk false no marca ninguna fila como resuelta', async () => {
    rows = [makeRow('BACKUP:c9:jobFailed', 2)];

    const result = await service.attachOpenTickets([], false);

    expect(repo.update).not.toHaveBeenCalled();
    expect(result).toEqual([]);
  });

  it('no resuelve filas abiertas de clientes con lectura caída aunque su ítem ya no esté', async () => {
    rows = [
      makeRow('BACKUP:c1:backup.failed', 1), // c1 ilegible
      makeRow('BACKUP:c2:backup.failed', 2), // c2 leído y ya sin ítem
    ];
    rows[1].clientId = 'c2';

    await service.attachOpenTickets([], true, new Set(['c1']));

    expect(repo.update).toHaveBeenCalledTimes(1);
    const [criteria] = repo.update.mock.calls[0] as unknown as [unknown];
    expect(JSON.stringify(criteria)).toContain('row-BACKUP:c2:backup.failed');
    expect(JSON.stringify(criteria)).not.toContain('row-BACKUP:c1:backup.failed');
  });

  it('una fila resuelta no se vuelve a adjuntar si el ítem reaparece', async () => {
    rows = [makeRow('BACKUP:c1:jobFailed', 777, new Date())];

    const result = await service.attachOpenTickets([makeItem('BACKUP:c1:jobFailed')], true);

    expect(result[0].odooTicketId).toBeNull();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('findOpen devuelve la fila abierta del ítem', async () => {
    rows = [makeRow('BACKUP:c1:jobFailed', 5)];
    expect((await service.findOpen('BACKUP:c1:jobFailed'))?.odooTicketId).toBe(5);
    expect(await service.findOpen('otro')).toBeNull();
  });

  it('save persiste la fila con itemId, clientId y odooTicketId', async () => {
    const saved = await service.save('BACKUP:c1:jobFailed', 'c1', 42);
    expect(repo.save).toHaveBeenCalledWith({ itemId: 'BACKUP:c1:jobFailed', clientId: 'c1', odooTicketId: 42 });
    expect(saved.odooTicketId).toBe(42);
  });

  it('attachOpenTickets no resuelve filas abiertas PRTG: solo considera las BACKUP:', async () => {
    rows = [makeRow('PRTG:c1:sensor:10', 55), makeRow('PRTG:c1:group:1760000000000', 56)];

    const result = await service.attachOpenTickets([makeItem('BACKUP:c1:backup.failed')], true);

    expect(repo.update).not.toHaveBeenCalled();
    expect(result[0].odooTicketId).toBeNull();
  });

  it('findOpenByPrefix devuelve solo las filas abiertas con ese prefijo', async () => {
    rows = [makeRow('PRTG:c1:sensor:10', 1), makeRow('BACKUP:c1:backup.failed', 2), makeRow('PRTG:c1:sensor:11', 3, new Date())];
    const found = await service.findOpenByPrefix('PRTG:');
    expect(found.map((r) => r.odooTicketId)).toEqual([1]);
  });

  it('saveCovering persiste con la etiqueta', async () => {
    const label = { clientName: 'ACME' } as never;
    await service.saveCovering('PRTG:c1:sensor:10', 'c1', 9, label);
    expect(repo.save).toHaveBeenCalledWith({ itemId: 'PRTG:c1:sensor:10', clientId: 'c1', odooTicketId: 9, label });
  });

  it('setRecovered marca recoveredAt de las filas', async () => {
    const at = new Date();
    await service.setRecovered(['a', 'b'], at);
    expect(repo.update).toHaveBeenCalledTimes(1);
    expect((repo.update.mock.calls[0] as unknown as [unknown, unknown])[1]).toEqual({ recoveredAt: at });
    repo.update.mockClear();
    await service.setRecovered([], at);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('updateLabel actualiza la etiqueta de la fila', async () => {
    const label = { clientName: 'ACME' } as never;
    await service.updateLabel('row-1', label);
    expect(repo.update).toHaveBeenCalledWith({ id: 'row-1' }, { label });
  });

  it('resolveByOdooTicket resuelve las filas abiertas de esos tickets', async () => {
    const at = new Date();
    await service.resolveByOdooTicket([5, 6], at);
    expect(repo.update).toHaveBeenCalledTimes(1);
    expect((repo.update.mock.calls[0] as unknown as [unknown, unknown])[1]).toEqual({ resolvedAt: at });
    repo.update.mockClear();
    await service.resolveByOdooTicket([], at);
    expect(repo.update).not.toHaveBeenCalled();
  });
});
