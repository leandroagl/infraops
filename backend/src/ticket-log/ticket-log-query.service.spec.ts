import { getDataSourceToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { buildTicketLogWhere, TicketLogQueryService } from './ticket-log-query.service';

describe('buildTicketLogWhere', () => {
  it('sin filtros → WHERE vacío', () => {
    expect(buildTicketLogWhere({})).toEqual({ sql: '', params: [] });
  });

  it('arma WHERE parametrizado sin interpolar valores', () => {
    const { sql, params } = buildTicketLogWhere({
      source: 'BACKUP',
      clientId: 'c-1',
      trigger: 'AUTO',
      userId: 'u-1',
      from: '2026-12-01',
      to: '2026-12-16',
    });

    expect(sql).toBe(
      'WHERE tl.source = $1 AND tl.client_id = $2 AND tl.trigger = $3 AND tl.user_id = $4'
        + ' AND tl.created_at >= $5 AND tl.created_at < ($6::date + 1)',
    );
    expect(params).toEqual(['BACKUP', 'c-1', 'AUTO', 'u-1', '2026-12-01', '2026-12-16']);
    expect(sql).not.toContain('c-1');
  });

  it('ignoreSource arma el WHERE sin el filtro de origen (para el conteo por origen)', () => {
    expect(buildTicketLogWhere({ source: 'BACKUP', clientId: 'c-1' }, { ignoreSource: true })).toEqual({
      sql: 'WHERE tl.client_id = $1',
      params: ['c-1'],
    });
  });
});

describe('TicketLogQueryService', () => {
  let service: TicketLogQueryService;
  let ds: { query: jest.Mock };

  const row = {
    id: 't1',
    created_at: new Date('2026-12-16T11:42:00Z'),
    odoo_ticket_id: 4530,
    source: 'TASK',
    trigger: 'MANUAL',
    user_id: 'u-1',
    user_name: 'Valen',
    client_id: 'c-1',
    client_name: 'Estudio Pérez',
    title: 'Mantenimiento de hosts VMware/BMC',
    source_ref: 'task-1',
  };

  beforeEach(async () => {
    ds = { query: jest.fn() };
    const module = await Test.createTestingModule({
      providers: [TicketLogQueryService, { provide: getDataSourceToken(), useValue: ds }],
    }).compile();
    service = module.get(TicketLogQueryService);
  });

  describe('list', () => {
    beforeEach(() => {
      ds.query
        // Resumen: conteo por origen y apertura (sin el filtro de origen).
        .mockResolvedValueOnce([
          { source: 'TASK', trigger: 'MANUAL', count: 2 },
          { source: 'BACKUP', trigger: 'AUTO', count: 5 },
          { source: 'BACKUP', trigger: 'MANUAL', count: 1 },
          { source: 'DEVIATION', trigger: null, count: 3 },
        ])
        // Total con todos los filtros (para paginar).
        .mockResolvedValueOnce([{ total: 6 }])
        .mockResolvedValueOnce([row]);
    });

    it('devuelve items con nombres de usuario y cliente, ordenados del más reciente', async () => {
      const res = await service.list({ page: 1, limit: 50 });

      expect(res.items).toEqual([
        {
          id: 't1',
          createdAt: '2026-12-16T11:42:00.000Z',
          odooTicketId: 4530,
          source: 'TASK',
          trigger: 'MANUAL',
          userId: 'u-1',
          userName: 'Valen',
          clientId: 'c-1',
          clientName: 'Estudio Pérez',
          title: 'Mantenimiento de hosts VMware/BMC',
          sourceRef: 'task-1',
        },
      ]);
      const [listSql] = ds.query.mock.calls[2];
      expect(listSql).toContain('ORDER BY tl.created_at DESC');
    });

    it('resumen: total, manuales, automáticos, sin dato y conteo por origen', async () => {
      const res = await service.list({ page: 1, limit: 50 });

      expect(res.summary).toEqual({
        total: 11,
        manual: 3,
        auto: 5,
        unknown: 3,
        bySource: { TASK: 2, CYCLE: 0, DEVIATION: 3, BACKUP: 6, NETWORK: 0, EXPIRATION: 0, PRTG: 0 },
      });
      expect(res.total).toBe(6);
    });

    it('el resumen ignora el filtro de origen; total y listado lo aplican', async () => {
      await service.list({ source: 'BACKUP', clientId: 'c-1', page: 2, limit: 20 });

      const [summarySql, summaryParams] = ds.query.mock.calls[0];
      expect(summarySql).not.toContain('tl.source =');
      expect(summaryParams).toEqual(['c-1']);

      const [, totalParams] = ds.query.mock.calls[1];
      expect(totalParams).toEqual(['BACKUP', 'c-1']);

      const [, listParams] = ds.query.mock.calls[2];
      expect(listParams).toEqual(['BACKUP', 'c-1', 20, 20]);
    });
  });

  describe('openers', () => {
    it('devuelve los usuarios que abrieron algún ticket, por nombre', async () => {
      ds.query.mockResolvedValueOnce([{ id: 'u-1', name: 'Valen' }]);

      await expect(service.openers()).resolves.toEqual([{ id: 'u-1', name: 'Valen' }]);
      expect(ds.query.mock.calls[0][0]).toContain('ORDER BY u.name');
    });
  });

  describe('exportCsv', () => {
    it('exporta con encabezado en español y celdas escapadas', async () => {
      ds.query.mockResolvedValueOnce([{ ...row, title: '=HYPERLINK("x")' }]);

      const csv = await service.exportCsv({ source: 'TASK' });

      const [header, line] = csv.split('\n');
      expect(header).toBe('fecha,ticket,origen,apertura,abierto_por,cliente,titulo');
      expect(line).toBe(
        '"2026-12-16T11:42:00.000Z","4530","TASK","MANUAL","Valen","Estudio Pérez","\'=HYPERLINK(""x"")"',
      );
      expect(ds.query.mock.calls[0][1]).toEqual(['TASK']);
    });
  });
});
