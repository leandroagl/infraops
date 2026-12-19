import { Test } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { SlaDigestService } from './sla-digest.service';
import { OdooSystemRpcService } from './odoo-system-rpc.service';
import { OdooDashboardService, OdooTicketScope } from './odoo-dashboard.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';

const NOW = new Date('2026-12-21T12:00:00Z'); // 09:00 AR

const SCOPE: OdooTicketScope = {
  teamIds: [7],
  doneStageIds: [100],
  excludedFromOpen: [100, 200],
  stageSequences: new Map([[5, 5], [100, 20], [200, 99]]),
  firstResponseSlaIds: [11],
  resolutionSlaIds: [22],
};

const TICKETS = [
  { id: 1, display_name: 'Caída VPN', user_id: [5, 'Enzo'], sla_deadline: '2026-12-20 13:00:00' },
  { id: 2, display_name: 'Impresora', user_id: [6, 'Valen'], sla_deadline: '2026-12-21 18:00:00' },
];

interface DispatchOverrides {
  tickets?: unknown[];
  slaStatus?: unknown[] | Error;
  users?: unknown[];
  postError?: (partnerId: number) => Error | null;
}

function dispatcher(o: DispatchOverrides = {}) {
  return async (model: string, method: string, args: unknown[]): Promise<unknown> => {
    if (model === 'helpdesk.ticket' && method === 'search_read') return o.tickets ?? TICKETS;
    if (model === 'helpdesk.sla.status') {
      if (o.slaStatus instanceof Error) throw o.slaStatus;
      return o.slaStatus ?? [];
    }
    if (model === 'res.users' && method === 'read') {
      return o.users ?? [
        { id: 5, partner_id: [50, 'Enzo'] },
        { id: 6, partner_id: [60, 'Valen'] },
      ];
    }
    if (model === 'res.partner' && method === 'message_post') {
      const partnerId = (args as number[][])[0][0];
      const err = o.postError?.(partnerId);
      if (err) throw err;
      return 999;
    }
    throw new Error(`llamada inesperada ${model}.${method}`);
  };
}

describe('SlaDigestService', () => {
  let svc: SlaDigestService;
  let rpc: jest.Mocked<OdooSystemRpcService>;
  let dashboard: jest.Mocked<OdooDashboardService>;
  let cfgSvc: jest.Mocked<IntegrationConfigService>;
  const originalEnv = process.env.SLA_DIGEST_ENABLED;

  const posts = () => rpc.callKw.mock.calls.filter(([m, meth]) => m === 'res.partner' && meth === 'message_post');

  beforeEach(async () => {
    rpc = { callKw: jest.fn() } as unknown as jest.Mocked<OdooSystemRpcService>;
    dashboard = { resolveTicketScope: jest.fn().mockResolvedValue(SCOPE) } as unknown as jest.Mocked<OdooDashboardService>;
    cfgSvc = {
      getOdooConfigDecrypted: jest.fn().mockResolvedValue({ url: 'https://o.test' }),
    } as unknown as jest.Mocked<IntegrationConfigService>;
    rpc.callKw.mockImplementation(dispatcher() as never);

    const module = await Test.createTestingModule({
      providers: [
        SlaDigestService,
        { provide: OdooSystemRpcService, useValue: rpc },
        { provide: OdooDashboardService, useValue: dashboard },
        { provide: IntegrationConfigService, useValue: cfgSvc },
      ],
    }).compile();
    svc = module.get(SlaDigestService);
  });

  afterEach(() => {
    if (originalEnv === undefined) delete process.env.SLA_DIGEST_ENABLED;
    else process.env.SLA_DIGEST_ENABLED = originalEnv;
  });

  it('consulta tickets con equipos, etapas abiertas, usuario, SLA y fin del día local', async () => {
    await svc.sendDigests(NOW);

    const call = rpc.callKw.mock.calls.find(([m, meth]) => m === 'helpdesk.ticket' && meth === 'search_read');
    expect(call).toBeDefined();
    expect(call![2]).toEqual([[
      ['team_id', 'in', [7]],
      ['stage_id', 'not in', [100, 200]],
      ['user_id', '!=', false],
      ['sla_deadline', '!=', false],
      ['sla_deadline', '<', '2026-12-22 03:00:00'],
    ]]);
    expect(call![3]).toEqual({
      fields: ['id', 'display_name', 'user_id', 'sla_deadline'],
      order: 'sla_deadline asc',
    });
  });

  it('un message_post por técnico en su res.partner, con partner_ids y kwargs fijos', async () => {
    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 2, failed: 0 });
    const calls = posts();
    expect(calls.map(c => c[2])).toEqual([[[50]], [[60]]]);
    const kwargs = calls[0][3] as Record<string, unknown>;
    expect(kwargs).toMatchObject({
      subject: 'Tus vencimientos SLA de hoy',
      partner_ids: [50],
      message_type: 'comment',
      subtype_xmlid: 'mail.mt_note',
      body_is_html: true,
      context: { lang: 'es_AR', mail_notify_author_mention: true },
    });
    expect(kwargs).not.toHaveProperty('author_id');
    expect(kwargs.body).toContain('Vencidos (1)');
    expect(kwargs.body).toContain('Caída VPN');
    expect((calls[1][3] as Record<string, unknown>).body).toContain('Vencen hoy (1)');
  });

  it('lee los partners de todos los técnicos en una sola llamada', async () => {
    await svc.sendDigests(NOW);
    const reads = rpc.callKw.mock.calls.filter(([m, meth]) => m === 'res.users' && meth === 'read');
    expect(reads).toHaveLength(1);
    expect(reads[0][2]).toEqual([[5, 6]]);
    expect(reads[0][3]).toEqual({ fields: ['partner_id'] });
  });

  it('sin tickets no lee usuarios ni postea', async () => {
    rpc.callKw.mockImplementation(dispatcher({ tickets: [] }) as never);

    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 0, failed: 0 });
    expect(rpc.callKw.mock.calls.some(([m]) => m === 'res.users' || m === 'res.partner')).toBe(false);
  });

  it('si falla el post de un técnico, el otro igual recibe el suyo', async () => {
    rpc.callKw.mockImplementation(dispatcher({
      postError: (p) => (p === 50 ? new Error('boom') : null),
    }) as never);

    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 1, failed: 1 });
    expect(posts().map(c => c[2])).toEqual([[[50]], [[60]]]);
  });

  it('técnico sin partner se saltea y los demás reciben', async () => {
    rpc.callKw.mockImplementation(dispatcher({ users: [{ id: 6, partner_id: [60, 'Valen'] }] }) as never);

    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 1, failed: 1 });
    expect(posts().map(c => c[2])).toEqual([[[60]]]);
  });

  it('si falla helpdesk.sla.status, envía igual sin etiqueta de tipo', async () => {
    rpc.callKw.mockImplementation(dispatcher({ slaStatus: new Error('sin permiso') }) as never);

    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 2, failed: 0 });
    for (const c of posts()) expect((c[3] as Record<string, unknown>).body).not.toContain('·');
  });

  it('etiqueta 1ª respuesta según el status con el mismo deadline', async () => {
    rpc.callKw.mockImplementation(dispatcher({
      slaStatus: [
        { ticket_id: [1, 'Caída VPN'], sla_id: [11, 'Primera respuesta'], deadline: '2026-12-20 13:00:00' },
        { ticket_id: [1, 'Caída VPN'], sla_id: [22, 'Resolución'], deadline: '2026-12-23 13:00:00' },
        { ticket_id: [2, 'Impresora'], sla_id: [22, 'Resolución'], deadline: '2026-12-21 18:00:00' },
      ],
    }) as never);

    await svc.sendDigests(NOW);

    const statusCall = rpc.callKw.mock.calls.find(([m]) => m === 'helpdesk.sla.status');
    expect(statusCall![2]).toEqual([[
      ['ticket_id', 'in', [1, 2]],
      ['reached_datetime', '=', false],
      ['sla_id', 'in', [11, 22]],
    ]]);
    const [enzo, valen] = posts().map(c => (c[3] as Record<string, unknown>).body as string);
    expect(enzo).toContain('Caída VPN</a> · 1ª respuesta');
    expect(valen).toContain('Impresora</a> · resolución');
  });

  it('sin políticas SLA no consulta helpdesk.sla.status', async () => {
    dashboard.resolveTicketScope.mockResolvedValue({ ...SCOPE, firstResponseSlaIds: [], resolutionSlaIds: [] });

    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 2, failed: 0 });
    expect(rpc.callKw.mock.calls.some(([m]) => m === 'helpdesk.sla.status')).toBe(false);
  });

  it('runDaily no hace nada si SLA_DIGEST_ENABLED es "false"', async () => {
    process.env.SLA_DIGEST_ENABLED = 'false';

    await svc.runDaily();

    expect(dashboard.resolveTicketScope).not.toHaveBeenCalled();
    expect(rpc.callKw).not.toHaveBeenCalled();
  });

  it('runDaily envía si SLA_DIGEST_ENABLED no está definida', async () => {
    delete process.env.SLA_DIGEST_ENABLED;

    await svc.runDaily();

    expect(posts()).toHaveLength(2);
  });

  it('runDaily no lanza si resolveTicketScope falla', async () => {
    dashboard.resolveTicketScope.mockRejectedValue(new ServiceUnavailableException('sin equipo'));

    await expect(svc.runDaily()).resolves.toBeUndefined();
    expect(rpc.callKw).not.toHaveBeenCalled();
  });
});
