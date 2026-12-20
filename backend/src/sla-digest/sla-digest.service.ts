import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { OdooSystemRpcService } from '../integrations/odoo/odoo-system-rpc.service';
import { OdooDashboardService, OdooTicketScope } from '../integrations/odoo/odoo-dashboard.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { SlaDigestSettingsService } from './sla-digest-settings.service';
import { localDateKey, shouldSendNow } from './sla-digest-schedule';
import {
  DIGEST_SUBJECT,
  DigestTicket,
  SlaKind,
  buildDigestHtml,
  groupDigests,
  parseOdooDatetime,
  slaDayWindow,
} from './sla-digest.format';

/** Nombre interno del chat al crearlo (Odoo muestra el de los miembros). */
const DIGEST_CHAT_NAME = 'InfraOps · SLA';

interface TicketRow {
  id: number;
  display_name: string;
  user_id: [number, string];
  sla_deadline: string;
}

interface UserRow {
  id: number;
  partner_id: [number, string] | false;
  notification_type: string; // 'email' | 'inbox'
}

interface SlaStatusRow {
  ticket_id: [number, string] | false;
  sla_id: [number, string] | false;
  deadline: string | false;
}

/**
 * Resumen diario de vencimientos SLA: cada técnico recibe, en su chat directo con el usuario
 * de sistema de Odoo (ondrabot), sus tickets vencidos y los que vencen hoy. Se usa chat y no
 * notificación porque aparece sin importar la preferencia del usuario y queda el historial.
 * A quien tiene la preferencia "por mail" además se le manda el mail.
 * Encendido, hora, días y equipos: Admin → Automatización → Resumen SLA (sla_digest_settings).
 */
@Injectable()
export class SlaDigestService {
  private readonly logger = new Logger(SlaDigestService.name);

  constructor(
    private readonly systemRpc: OdooSystemRpcService,
    private readonly dashboard: OdooDashboardService,
    private readonly integrationConfigService: IntegrationConfigService,
    private readonly settings: SlaDigestSettingsService,
  ) {}

  /**
   * Corre cada 15 min y envía si toca según la config. Marca el día antes de enviar: una corrida
   * lenta no se duplica y, si Odoo falla, no reintenta ese día.
   */
  @Cron('*/15 * * * *', { timeZone: 'America/Argentina/Buenos_Aires' })
  async runScheduled(now: Date = new Date()): Promise<void> {
    try {
      const cfg = await this.settings.get();
      if (!shouldSendNow(cfg, now)) return;
      await this.settings.markSent(localDateKey(now));
      await this.sendDigests(now, cfg.teamIds);
    } catch (err) {
      this.logger.error(`Resumen SLA: no se pudo enviar — ${(err as Error).message}`);
    }
  }

  /** sent/failed = chats; mailed = mails a quienes tienen la preferencia de notificaciones por mail. */
  async sendDigests(now: Date = new Date(), teamIds?: number[]): Promise<{ sent: number; failed: number; mailed: number }> {
    const odooCfg = await this.integrationConfigService.getOdooConfigDecrypted();
    const teams = teamIds ?? (await this.settings.get()).teamIds;
    const doneStageNames = [...new Set([odooCfg.stageDoneName, odooCfg.supportStageDoneName].filter(Boolean))];
    const scope = await this.dashboard.resolveTicketScopeFor(teams, doneStageNames);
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
    if (rows.length === 0) return { sent: 0, failed: 0, mailed: 0 };

    const kinds = await this.resolveSlaKinds(rows, scope);
    const tickets: DigestTicket[] = rows.map(r => ({
      id: r.id,
      name: r.display_name,
      userId: r.user_id[0],
      deadline: parseOdooDatetime(r.sla_deadline),
      slaKind: kinds.get(r.id) ?? null,
    }));
    const digests = groupDigests(tickets, now);

    const users = await this.systemRpc.callKw<UserRow[]>(
      'res.users', 'read', [digests.map(d => d.userId)], { fields: ['partner_id', 'notification_type'] },
    );
    const userById = new Map(users.filter(u => Array.isArray(u.partner_id)).map(u => [u.id, u]));
    const { url, username } = odooCfg;
    const botPartnerId = await this.resolveSystemPartnerId(username);

    let sent = 0;
    let failed = 0;
    let mailed = 0;
    for (const digest of digests) {
      const user = userById.get(digest.userId);
      if (!user) {
        this.logger.warn(`Resumen SLA: usuario Odoo ${digest.userId} sin partner, se saltea`);
        failed++;
        continue;
      }
      const partnerId = (user.partner_id as [number, string])[0];
      const html = buildDigestHtml(digest, url);
      try {
        const channelId = await this.getOrCreateChat(botPartnerId, partnerId);
        await this.systemRpc.callKw('discuss.channel', 'message_post', [[channelId]], {
          body: `<p><b>${DIGEST_SUBJECT}</b></p>${html}`,
          body_is_html: true,
          message_type: 'comment',
          subtype_xmlid: 'mail.mt_comment',
        });
        sent++;
      } catch (err) {
        this.logger.error(`Resumen SLA: falló el chat al usuario Odoo ${digest.userId} — ${(err as Error).message}`);
        failed++;
      }
      if (user.notification_type === 'email') {
        try {
          await this.postMail(partnerId, html);
          mailed++;
        } catch (err) {
          this.logger.error(`Resumen SLA: falló el mail al usuario Odoo ${digest.userId} — ${(err as Error).message}`);
        }
      }
    }
    this.logger.log(`Resumen SLA: ${sent} chats enviados, ${failed} con error, ${mailed} mails`);
    return { sent, failed, mailed };
  }

  /**
   * Nota dirigida al técnico en su res.partner: con la preferencia "por mail" Odoo la envía como mail
   * (no hay parámetro para forzar el canal: lo decide la preferencia del destinatario).
   */
  private async postMail(partnerId: number, html: string): Promise<void> {
    await this.systemRpc.callKw('res.partner', 'message_post', [[partnerId]], {
      subject: DIGEST_SUBJECT,
      body: html,
      body_is_html: true,
      partner_ids: [partnerId],
      message_type: 'comment',
      subtype_xmlid: 'mail.mt_note',
      context: { lang: 'es_AR', mail_notify_author_mention: true },
    });
  }

  /** Partner del usuario de sistema (el de las credenciales de Odoo): autor de los chats. */
  private async resolveSystemPartnerId(login: string): Promise<number> {
    const rows = await this.systemRpc.callKw<Array<{ id: number; partner_id: [number, string] | false }>>(
      'res.users', 'search_read', [[['login', '=', login]]], { fields: ['partner_id'] },
    );
    const partner = rows[0]?.partner_id;
    if (!Array.isArray(partner)) throw new Error(`usuario de sistema ${login} no encontrado en Odoo`);
    return partner[0];
  }

  /** Chat 1 a 1 entre el bot y el técnico (o del bot consigo mismo); lo crea si no existe. */
  private async getOrCreateChat(botPartnerId: number, partnerId: number): Promise<number> {
    const members = [...new Set([botPartnerId, partnerId])];
    const chats = await this.systemRpc.callKw<Array<{ id: number; channel_member_ids: number[] }>>(
      'discuss.channel', 'search_read',
      [[['channel_type', '=', 'chat'], ...members.map(p => ['channel_member_ids.partner_id', '=', p])]],
      { fields: ['channel_member_ids'] },
    );
    const existing = chats.find(c => c.channel_member_ids.length === members.length);
    if (existing) return existing.id;
    return this.systemRpc.callKw<number>('discuss.channel', 'create', [{
      name: DIGEST_CHAT_NAME,
      channel_type: 'chat',
      channel_member_ids: members.map(p => [0, 0, { partner_id: p }]),
    }], {});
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
