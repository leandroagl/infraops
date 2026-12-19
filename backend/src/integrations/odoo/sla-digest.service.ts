import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { OdooSystemRpcService } from './odoo-system-rpc.service';
import { OdooDashboardService, OdooTicketScope } from './odoo-dashboard.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import {
  DIGEST_SUBJECT,
  DigestTicket,
  SlaKind,
  buildDigestHtml,
  groupDigests,
  parseOdooDatetime,
  slaDayWindow,
} from './sla-digest.format';

interface TicketRow {
  id: number;
  display_name: string;
  user_id: [number, string];
  sla_deadline: string;
}

interface SlaStatusRow {
  ticket_id: [number, string] | false;
  sla_id: [number, string] | false;
  deadline: string | false;
}

/**
 * Resumen diario de vencimientos SLA: cada técnico recibe una notificación de Odoo
 * (message_post en su res.partner, a nombre del usuario de sistema) con sus tickets
 * vencidos y los que vencen hoy. Se apaga con SLA_DIGEST_ENABLED=false.
 */
@Injectable()
export class SlaDigestService {
  private readonly logger = new Logger(SlaDigestService.name);

  constructor(
    private readonly systemRpc: OdooSystemRpcService,
    private readonly dashboard: OdooDashboardService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  @Cron('0 9 * * 1-5', { timeZone: 'America/Argentina/Buenos_Aires' })
  async runDaily(): Promise<void> {
    if (process.env.SLA_DIGEST_ENABLED === 'false') return;
    try {
      await this.sendDigests();
    } catch (err) {
      this.logger.error(`Resumen SLA: no se pudo leer Odoo — ${(err as Error).message}`);
    }
  }

  async sendDigests(now: Date = new Date()): Promise<{ sent: number; failed: number }> {
    const scope = await this.dashboard.resolveTicketScope();
    const { endStr } = slaDayWindow(now);

    const rows = await this.systemRpc.callKw<TicketRow[]>(
      'helpdesk.ticket', 'search_read',
      [[
        ['team_id', 'in', scope.teamIds],
        ['stage_id', 'not in', scope.excludedFromOpen],
        ['user_id', '!=', false],
        ['sla_deadline', '!=', false],
        ['sla_deadline', '<', endStr],
      ]],
      { fields: ['id', 'display_name', 'user_id', 'sla_deadline'], order: 'sla_deadline asc' },
    );
    if (rows.length === 0) return { sent: 0, failed: 0 };

    const kinds = await this.resolveSlaKinds(rows, scope);
    const tickets: DigestTicket[] = rows.map(r => ({
      id: r.id,
      name: r.display_name,
      userId: r.user_id[0],
      deadline: parseOdooDatetime(r.sla_deadline),
      slaKind: kinds.get(r.id) ?? null,
    }));
    const digests = groupDigests(tickets, now);

    const users = await this.systemRpc.callKw<Array<{ id: number; partner_id: [number, string] | false }>>(
      'res.users', 'read', [digests.map(d => d.userId)], { fields: ['partner_id'] },
    );
    const partnerByUser = new Map(
      users.filter(u => Array.isArray(u.partner_id)).map(u => [u.id, (u.partner_id as [number, string])[0]]),
    );
    const { url } = await this.integrationConfigService.getOdooConfigDecrypted();

    let sent = 0;
    let failed = 0;
    for (const digest of digests) {
      const partnerId = partnerByUser.get(digest.userId);
      if (partnerId === undefined) {
        this.logger.warn(`Resumen SLA: usuario Odoo ${digest.userId} sin partner, se saltea`);
        failed++;
        continue;
      }
      try {
        await this.systemRpc.callKw('res.partner', 'message_post', [[partnerId]], {
          subject: DIGEST_SUBJECT,
          body: buildDigestHtml(digest, url),
          body_is_html: true,
          partner_ids: [partnerId],
          message_type: 'comment',
          subtype_xmlid: 'mail.mt_note',
          context: { lang: 'es_AR', mail_notify_author_mention: true },
        });
        sent++;
      } catch (err) {
        this.logger.error(`Resumen SLA: falló el aviso al usuario Odoo ${digest.userId} — ${(err as Error).message}`);
        failed++;
      }
    }
    this.logger.log(`Resumen SLA: ${sent} enviados, ${failed} con error`);
    return { sent, failed };
  }

  /** Tipo de SLA de cada ticket: el status pendiente cuyo deadline coincide con sla_deadline. */
  private async resolveSlaKinds(rows: TicketRow[], scope: OdooTicketScope): Promise<Map<number, SlaKind>> {
    const kinds = new Map<number, SlaKind>();
    const slaIds = [...scope.firstResponseSlaIds, ...scope.resolutionSlaIds];
    if (slaIds.length === 0) return kinds;

    let statuses: SlaStatusRow[];
    try {
      statuses = await this.systemRpc.callKw<SlaStatusRow[]>(
        'helpdesk.sla.status', 'search_read',
        [[['ticket_id', 'in', rows.map(r => r.id)], ['reached_datetime', '=', false], ['sla_id', 'in', slaIds]]],
        { fields: ['ticket_id', 'sla_id', 'deadline'] },
      );
    } catch (err) {
      this.logger.warn(`Resumen SLA: sin tipo de SLA — ${(err as Error).message}`);
      return kinds;
    }

    const deadlineById = new Map(rows.map(r => [r.id, r.sla_deadline]));
    for (const st of statuses) {
      if (!Array.isArray(st.ticket_id) || !Array.isArray(st.sla_id)) continue;
      const ticketId = st.ticket_id[0];
      if (st.deadline !== deadlineById.get(ticketId)) continue;
      const slaId = st.sla_id[0];
      if (scope.firstResponseSlaIds.includes(slaId)) kinds.set(ticketId, 'FIRST_RESPONSE');
      else if (scope.resolutionSlaIds.includes(slaId)) kinds.set(ticketId, 'RESOLUTION');
    }
    return kinds;
  }
}
