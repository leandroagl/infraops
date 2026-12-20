import { Test } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { SlaDigestService } from './sla-digest.service';
import { OdooSystemRpcService } from '../integrations/odoo/odoo-system-rpc.service';
import { OdooDashboardService, OdooTicketScope } from '../integrations/odoo/odoo-dashboard.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { SlaDigestSettingsService } from './sla-digest-settings.service';
import { SlaDigestConfig } from './sla-digest-schedule';

const NOW = new Date('2026-12-21T12:00:00Z'); // 09:00 AR
const BOT_PARTNER = 1;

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
  systemUser?: unknown[];
  /** Chats existentes del bot por partner del técnico; por defecto Enzo (50) ya tiene el 500. */
  chats?: Record<number, Array<{ id: number; channel_member_ids: number[] }>>;
  postError?: (channelId: number) => Error | null;
  mailError?: (partnerId: number) => Error | null;
}

/** Partner del técnico buscado en el dominio de discuss.channel (el que no es el bot). */
function techPartnerOf(args: unknown[]): number {
  const domain = (args as unknown[][][])[0];
  const partners = domain.filter(c => c[0] === 'channel_member_ids.partner_id').map(c => c[2] as number);
  return partners.find(p => p !== BOT_PARTNER) ?? BOT_PARTNER;
}

function dispatcher(o: DispatchOverrides = {}) {
  const chats = o.chats ?? { 50: [{ id: 500, channel_member_ids: [901, 902] }] };
  return async (model: string, method: string, args: unknown[]): Promise<unknown> => {
    if (model === 'helpdesk.ticket' && method === 'search_read') return o.tickets ?? TICKETS;
    if (model === 'helpdesk.sla.status') {
      if (o.slaStatus instanceof Error) throw o.slaStatus;
      return o.slaStatus ?? [];
    }
    if (model === 'res.users' && method === 'search_read') {
      return o.systemUser ?? [{ id: 2, partner_id: [BOT_PARTNER, 'ondrabot'] }];
    }
    if (model === 'res.users' && method === 'read') {
      return o.users ?? [
        { id: 5, partner_id: [50, 'Enzo'], notification_type: 'inbox' },
        { id: 6, partner_id: [60, 'Valen'], notification_type: 'inbox' },
      ];
    }
    if (model === 'res.partner' && method === 'message_post') {
      const partnerId = (args as number[][])[0][0];
      const err = o.mailError?.(partnerId);
      if (err) throw err;
      return [998];
    }
    if (model === 'discuss.channel' && method === 'search_read') return chats[techPartnerOf(args)] ?? [];
    if (model === 'discuss.channel' && method === 'create') {
      const members = (args as Array<{ channel_member_ids: Array<[number, number, { partner_id: number }]> }>)[0]
        .channel_member_ids.map(m => m[2].partner_id);
      return members.find(p => p !== BOT_PARTNER) === 60 ? 600 : 700;
    }
    if (model === 'discuss.channel' && method === 'message_post') {
      const channelId = (args as number[][])[0][0];
      const err = o.postError?.(channelId);
      if (err) throw err;
      return [999];
    }
    throw new Error(`llamada inesperada ${model}.${method}`);
  };
}

describe('SlaDigestService', () => {
  let svc: SlaDigestService;
  let rpc: jest.Mocked<OdooSystemRpcService>;
  let dashboard: jest.Mocked<OdooDashboardService>;
  let cfgSvc: jest.Mocked<IntegrationConfigService>;
  let settings: { get: jest.Mock; markSent: jest.Mock };
  const digestCfg = (over: Partial<SlaDigestConfig> = {}): SlaDigestConfig => ({
    enabled: true, sendTime: '09:00', weekdays: [1, 2, 3, 4, 5], teamIds: [7], lastSentOn: null, ...over,
  });

  const calls = (model: string, method: string) =>
    rpc.callKw.mock.calls.filter(([m, meth]) => m === model && meth === method);
  const posts = () => calls('discuss.channel', 'message_post');
  const bodyOf = (c: unknown[]) => (c[3] as Record<string, unknown>).body as string;

  beforeEach(async () => {
    rpc = { callKw: jest.fn() } as unknown as jest.Mocked<OdooSystemRpcService>;
    dashboard = { resolveTicketScopeFor: jest.fn().mockResolvedValue(SCOPE) } as unknown as jest.Mocked<OdooDashboardService>;
    cfgSvc = {
      getOdooConfigDecrypted: jest.fn().mockResolvedValue({
        url: 'https://o.test', username: 'ondrabot@ondra.com.ar', stageDoneName: 'Hecho', supportStageDoneName: 'Solved',
      }),
    } as unknown as jest.Mocked<IntegrationConfigService>;
    settings = { get: jest.fn().mockResolvedValue(digestCfg()), markSent: jest.fn().mockResolvedValue(undefined) };
    rpc.callKw.mockImplementation(dispatcher() as never);

    const module = await Test.createTestingModule({
      providers: [
        SlaDigestService,
        { provide: OdooSystemRpcService, useValue: rpc },
        { provide: OdooDashboardService, useValue: dashboard },
        { provide: IntegrationConfigService, useValue: cfgSvc },
        { provide: SlaDigestSettingsService, useValue: settings },
      ],
    }).compile();
    svc = module.get(SlaDigestService);
  });

  it('consulta tickets con equipos, etapas abiertas, usuario, SLA y fin del día local', async () => {
    await svc.sendDigests(NOW);

    const [call] = calls('helpdesk.ticket', 'search_read');
    expect(call[2]).toEqual([[
      ['team_id', 'in', [7]],
      ['stage_id', 'not in', [100, 200]],
      ['user_id', '!=', false],
      ['sla_deadline', '!=', false],
      ['sla_deadline', '<', '2026-12-22 03:00:00'],
    ]]);
    expect(call[3]).toEqual({
      fields: ['id', 'display_name', 'user_id', 'sla_deadline'],
      order: 'sla_deadline asc',
    });
  });

  it('resuelve el partner del usuario de sistema por el login de la config', async () => {
    await svc.sendDigests(NOW);

    const [call] = calls('res.users', 'search_read');
    expect(call[2]).toEqual([[['login', '=', 'ondrabot@ondra.com.ar']]]);
    expect(call[3]).toEqual({ fields: ['partner_id'] });
  });

  it('busca el chat entre el bot y cada técnico', async () => {
    await svc.sendDigests(NOW);

    const searches = calls('discuss.channel', 'search_read');
    expect(searches[0][2]).toEqual([[
      ['channel_type', '=', 'chat'],
      ['channel_member_ids.partner_id', '=', BOT_PARTNER],
      ['channel_member_ids.partner_id', '=', 50],
    ]]);
    expect(searches[0][3]).toEqual({ fields: ['channel_member_ids'] });
  });

  it('usa el chat existente y crea el que falta', async () => {
    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 2, failed: 0, mailed: 0 });
    const creates = calls('discuss.channel', 'create');
    expect(creates).toHaveLength(1);
    expect(creates[0][2]).toEqual([{
      name: 'InfraOps · SLA',
      channel_type: 'chat',
      channel_member_ids: [[0, 0, { partner_id: BOT_PARTNER }], [0, 0, { partner_id: 60 }]],
    }]);
    expect(posts().map(c => c[2])).toEqual([[[500]], [[600]]]);
  });

  it('ignora chats encontrados que no son 1 a 1 con el técnico', async () => {
    rpc.callKw.mockImplementation(dispatcher({
      chats: { 50: [{ id: 501, channel_member_ids: [901] }] }, // solo el bot: no es el chat con Enzo
    }) as never);

    await svc.sendDigests(NOW);

    expect(calls('discuss.channel', 'create')).toHaveLength(2);
    expect(posts()[0][2]).toEqual([[700]]);
  });

  it('si el técnico es el propio usuario de sistema, usa su chat consigo mismo', async () => {
    rpc.callKw.mockImplementation(dispatcher({
      users: [{ id: 5, partner_id: [BOT_PARTNER, 'ondrabot'], notification_type: 'inbox' }, { id: 6, partner_id: [60, 'Valen'], notification_type: 'inbox' }],
      chats: { [BOT_PARTNER]: [{ id: 800, channel_member_ids: [901] }] },
    }) as never);

    await svc.sendDigests(NOW);

    expect(posts()[0][2]).toEqual([[800]]);
  });

  it('publica el resumen en el chat como comentario HTML con el título', async () => {
    await svc.sendDigests(NOW);

    const kwargs = posts()[0][3] as Record<string, unknown>;
    expect(kwargs).toMatchObject({
      body_is_html: true,
      message_type: 'comment',
      subtype_xmlid: 'mail.mt_comment',
    });
    expect(kwargs).not.toHaveProperty('author_id');
    const body = bodyOf(posts()[0]);
    expect(body.startsWith('<p><b>Tus vencimientos SLA de hoy</b></p>')).toBe(true);
    expect(body).toContain('Vencidos (1)');
    expect(body).toContain('Caída VPN');
    expect(bodyOf(posts()[1])).toContain('Vencen hoy (1)');
  });

  it('lee los partners de todos los técnicos en una sola llamada', async () => {
    await svc.sendDigests(NOW);
    const reads = calls('res.users', 'read');
    expect(reads).toHaveLength(1);
    expect(reads[0][2]).toEqual([[5, 6]]);
    expect(reads[0][3]).toEqual({ fields: ['partner_id', 'notification_type'] });
  });

  it('sin tickets no lee usuarios ni toca chats', async () => {
    rpc.callKw.mockImplementation(dispatcher({ tickets: [] }) as never);

    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 0, failed: 0, mailed: 0 });
    expect(rpc.callKw.mock.calls.some(([m]) => m === 'res.users' || m === 'discuss.channel')).toBe(false);
  });

  it('si falla el post de un técnico, el otro igual recibe el suyo', async () => {
    rpc.callKw.mockImplementation(dispatcher({
      postError: (channelId) => (channelId === 500 ? new Error('boom') : null),
    }) as never);

    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 1, failed: 1, mailed: 0 });
    expect(posts().map(c => c[2])).toEqual([[[500]], [[600]]]);
  });

  it('técnico sin partner se saltea y los demás reciben', async () => {
    rpc.callKw.mockImplementation(dispatcher({ users: [{ id: 6, partner_id: [60, 'Valen'], notification_type: 'inbox' }] }) as never);

    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 1, failed: 1, mailed: 0 });
    expect(posts().map(c => c[2])).toEqual([[[600]]]);
  });

  describe('mail para quien tiene la preferencia de notificaciones por mail', () => {
    const emailUsers = [
      { id: 5, partner_id: [50, 'Enzo'], notification_type: 'email' },
      { id: 6, partner_id: [60, 'Valen'], notification_type: 'inbox' },
    ];
    const mails = () => calls('res.partner', 'message_post');

    it('además del chat, postea en su res.partner dirigido a él (Odoo lo manda por mail)', async () => {
      rpc.callKw.mockImplementation(dispatcher({ users: emailUsers }) as never);

      const result = await svc.sendDigests(NOW);

      expect(result).toEqual({ sent: 2, failed: 0, mailed: 1 });
      expect(posts()).toHaveLength(2);
      expect(mails()).toHaveLength(1);
      expect(mails()[0][2]).toEqual([[50]]);
      const kwargs = mails()[0][3] as Record<string, unknown>;
      expect(kwargs).toMatchObject({
        subject: 'Tus vencimientos SLA de hoy',
        partner_ids: [50],
        body_is_html: true,
        message_type: 'comment',
        subtype_xmlid: 'mail.mt_note',
        context: { lang: 'es_AR', mail_notify_author_mention: true },
      });
      expect(kwargs).not.toHaveProperty('author_id');
      expect(kwargs.body).toContain('Caída VPN');
    });

    it('a quien tiene notificaciones en Odoo no le manda mail', async () => {
      await svc.sendDigests(NOW);
      expect(mails()).toHaveLength(0);
    });

    it('si falla el mail, el chat cuenta como enviado y sigue con los demás', async () => {
      rpc.callKw.mockImplementation(dispatcher({
        users: emailUsers.map(u => ({ ...u, notification_type: 'email' })),
        mailError: (p) => (p === 50 ? new Error('smtp') : null),
      }) as never);

      const result = await svc.sendDigests(NOW);

      expect(result).toEqual({ sent: 2, failed: 0, mailed: 1 });
      expect(mails().map(c => c[2])).toEqual([[[50]], [[60]]]);
    });

    it('si falla el chat, igual le manda el mail', async () => {
      rpc.callKw.mockImplementation(dispatcher({
        users: emailUsers,
        postError: (channelId) => (channelId === 500 ? new Error('boom') : null),
      }) as never);

      const result = await svc.sendDigests(NOW);

      expect(result).toEqual({ sent: 1, failed: 1, mailed: 1 });
      expect(mails()[0][2]).toEqual([[50]]);
    });
  });

  it('sin usuario de sistema en Odoo falla la corrida sin postear', async () => {
    rpc.callKw.mockImplementation(dispatcher({ systemUser: [] }) as never);

    await expect(svc.sendDigests(NOW)).rejects.toThrow();
    expect(posts()).toHaveLength(0);
  });

  it('si falla helpdesk.sla.status, envía igual sin etiqueta de tipo', async () => {
    rpc.callKw.mockImplementation(dispatcher({ slaStatus: new Error('sin permiso') }) as never);

    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 2, failed: 0, mailed: 0 });
    for (const c of posts()) expect(bodyOf(c)).not.toContain('·');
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

    const [statusCall] = calls('helpdesk.sla.status', 'search_read');
    expect(statusCall[2]).toEqual([[
      ['ticket_id', 'in', [1, 2]],
      ['reached_datetime', '=', false],
      ['sla_id', 'in', [11, 22]],
    ]]);
    const [enzo, valen] = posts().map(bodyOf);
    expect(enzo).toContain('Caída VPN</a> · 1ª respuesta');
    expect(valen).toContain('Impresora</a> · resolución');
  });

  it('sin políticas SLA no consulta helpdesk.sla.status', async () => {
    dashboard.resolveTicketScopeFor.mockResolvedValue({ ...SCOPE, firstResponseSlaIds: [], resolutionSlaIds: [] });

    const result = await svc.sendDigests(NOW);

    expect(result).toEqual({ sent: 2, failed: 0, mailed: 0 });
    expect(rpc.callKw.mock.calls.some(([m]) => m === 'helpdesk.sla.status')).toBe(false);
  });

  it('usa los equipos de la config y las etapas hecho de Mantenimientos y Soporte', async () => {
    settings.get.mockResolvedValue(digestCfg({ teamIds: [1, 2, 3] }));
    dashboard.resolveTicketScopeFor.mockResolvedValue({ ...SCOPE, teamIds: [1, 2, 3] });

    await svc.sendDigests(NOW);

    expect(dashboard.resolveTicketScopeFor).toHaveBeenCalledWith([1, 2, 3], ['Hecho', 'Solved']);
    const [call] = calls('helpdesk.ticket', 'search_read');
    expect((call[2] as unknown[][])[0][0]).toEqual(['team_id', 'in', [1, 2, 3]]);
  });

  describe('runScheduled', () => {
    it('cuando toca, marca el día como enviado antes de buscar tickets', async () => {
      await svc.runScheduled(NOW);

      expect(settings.markSent).toHaveBeenCalledWith('2026-12-21');
      const [ticketCallOrder] = rpc.callKw.mock.invocationCallOrder;
      expect(settings.markSent.mock.invocationCallOrder[0]).toBeLessThan(ticketCallOrder);
      expect(posts()).toHaveLength(2);
    });

    it('apagado no busca tickets ni marca envío', async () => {
      settings.get.mockResolvedValue(digestCfg({ enabled: false }));

      await svc.runScheduled(NOW);

      expect(settings.markSent).not.toHaveBeenCalled();
      expect(rpc.callKw).not.toHaveBeenCalled();
    });

    it('ya enviado hoy no vuelve a enviar', async () => {
      settings.get.mockResolvedValue(digestCfg({ lastSentOn: '2026-12-21' }));

      await svc.runScheduled(NOW);

      expect(rpc.callKw).not.toHaveBeenCalled();
    });

    it('sin equipos no envía', async () => {
      settings.get.mockResolvedValue(digestCfg({ teamIds: [] }));

      await svc.runScheduled(NOW);

      expect(settings.markSent).not.toHaveBeenCalled();
      expect(rpc.callKw).not.toHaveBeenCalled();
    });

    it('no lanza si falla la lectura de Odoo (y no reintenta: el día queda marcado)', async () => {
      dashboard.resolveTicketScopeFor.mockRejectedValue(new ServiceUnavailableException('caído'));

      await expect(svc.runScheduled(NOW)).resolves.toBeUndefined();
      expect(settings.markSent).toHaveBeenCalledWith('2026-12-21');
    });
  });
});
