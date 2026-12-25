import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { Client } from '../../clients/client.entity';
import { ClientSubscriptionHourSnapshot } from '../../clients/client-subscription-hour-snapshot.entity';
import { User } from '../../users/user.entity';
import { Technician } from '../../technicians/technician.entity';
import { OdooSystemRpcService } from './odoo-system-rpc.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import { OdooPartner } from './dto/odoo-partner.dto';
import { OdooUser } from './dto/odoo-user.dto';
import { OdooSyncResult } from './dto/odoo-sync-result.dto';
import { OdooSyncStatusDto } from './dto/odoo-sync-status.dto';
import { ClientSubscriptionHoursDto } from './dto/client-subscription-hours.dto';
import { ClientActiveServicesDto, ClientServiceDto } from './dto/client-active-services.dto';
import { SERVICE_PRODUCT_DISPLAY_NAME_OVERRIDES } from './service-product-display-names';
import { TaskType } from '../../tasks/task-type.enum';
import { TaskConfigService } from '../../task-config/task-config.service';
import { TICKET_DESCRIPTION_DEFAULTS, TIMESHEET_DESCRIPTION_DEFAULT } from '../../task-config/task-description-defaults';
import { plainTextToHtml } from '../../task-config/plain-text-to-html';
import { ExpirationItemDto, ExpirationType } from '../../notifications/dto/expiration-item.dto';
import { ExpirationSettingsService } from '../../expiration-settings/expiration-settings.service';

const DEFAULT_EXPIRATION_TYPE_LABELS: Record<ExpirationType, string> = {
  asset_warranty: 'Garantía',
  certificate:    'Certificado',
  domain:         'Dominio',
  software:       'Licencia',
  service_review: 'Revisión de servicio',
};

const TICKET_META: Record<TaskType, { name: string }> = {
  [TaskType.SERVER_HOST_MAINTENANCE]:    { name: 'Mantenimiento de hosts VMware/BMC' },
  [TaskType.WINDOWS_DOMAIN_MAINTENANCE]: { name: 'Mantenimiento de servidores y dominio Windows' },
  [TaskType.ROUTER_MAINTENANCE]:         { name: 'Mantenimiento de router y firewall' },
  [TaskType.QNAP_MAINTENANCE]:           { name: 'Mantenimiento repositorio de backups QNAP/NAS' },
  [TaskType.VEEAM_BACKUP]:               { name: 'Mantenimiento de backups Veeam' },
  [TaskType.TERMINAL_MAINTENANCE]:       { name: 'Mantenimiento de terminales' },
  [TaskType.SITE_VISIT]:                 { name: 'Visita técnica presencial' },
  [TaskType.AV_CONTROL]:                 { name: 'Control de antivirus' },
  [TaskType.UPS_CONTROL]:               { name: 'Control de UPS' },
  [TaskType.ENDPOINT_INVENTORY]:         { name: 'Inventario de endpoints' },
  [TaskType.EXPIRATION_CONTROL]:         { name: 'Vencimiento' },
};

/** Nombre del ticket de un vencimiento: nombre del tipo (o el default) – ítem. También lo usa el registro de tickets. */
export function expirationTicketName(item: ExpirationItemDto, taskName?: string | null): string {
  const typeLabel = taskName?.trim() || DEFAULT_EXPIRATION_TYPE_LABELS[item.type];
  return `${typeLabel} – ${item.itemName}`;
}

/** Nombre con el que se abre en Odoo el ticket de un tipo de tarea (también lo usa el registro de tickets). */
export function ticketNameFor(taskType: TaskType): string {
  return TICKET_META[taskType].name;
}

@Injectable()
export class OdooService {
  private readonly logger = new Logger(OdooService.name);

  constructor(
    private readonly systemRpc: OdooSystemRpcService,
    private readonly integrationConfigService: IntegrationConfigService,
    private readonly taskConfigService: TaskConfigService,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Technician)
    private readonly technicianRepo: Repository<Technician>,
    @InjectRepository(ClientSubscriptionHourSnapshot)
    private readonly snapshotRepo: Repository<ClientSubscriptionHourSnapshot>,
    private readonly expirationSettings: ExpirationSettingsService,
  ) {}

  async syncPartners(): Promise<OdooSyncResult> {
    const [odooPartners, localClients] = await Promise.all([
      this.systemRpc.callKw<OdooPartner[]>(
        'res.partner',
        'search_read',
        [
          [
            ['is_company', '=', true],
            ['vat', '!=', false],
          ],
        ],
        { fields: ['id', 'name', 'vat'] },
      ),
      this.clientRepo.find(),
    ]);

    const clientByCuit = new Map(
      localClients
        .filter((c) => c.taxIdNumber)
        .map((c) => [c.taxIdNumber!.replace(/-/g, ''), c]),
    );

    let matched = 0;
    const unmatched: string[] = [];

    for (const partner of odooPartners) {
      if (!partner.vat) {
        unmatched.push(
          typeof partner.name === 'string' ? partner.name : `id:${partner.id}`,
        );
        continue;
      }
      const client = clientByCuit.get(partner.vat.replace(/-/g, ''));
      if (client) {
        await this.clientRepo.update(client.id, {
          odooPartnerId: partner.id,
          odooSyncedAt: new Date(),
        });
        matched++;
      } else {
        unmatched.push(
          typeof partner.name === 'string' ? partner.name : partner.vat,
        );
      }
    }

    return { matched, unmatched, total: odooPartners.length };
  }

  /** Corre 10 min después del sync de clientes con InfraDoc (cada 4h, en
   * ClientsService) para emparejar por CUIT los clientes recién creados. */
  @Cron('10 */4 * * *')
  async scheduledPartnersSync(): Promise<void> {
    try {
      const result = await this.syncPartners();
      this.logger.log(
        `Sync periódico de partners completado: ${result.matched}/${result.total} emparejados`,
      );
    } catch (err: unknown) {
      this.logger.error(
        'Sync periódico de partners fallido — Odoo puede no estar disponible',
        err,
      );
    }
  }

  async syncUsers(): Promise<OdooSyncResult> {
    const [odooUsers, localUsers] = await Promise.all([
      this.systemRpc.callKw<OdooUser[]>(
        'res.users',
        'search_read',
        [[['active', '=', true]]],
        { fields: ['id', 'login', 'name'] },
      ),
      this.userRepo.find({ where: { isActive: true } }),
    ]);

    const userByEmail = new Map(localUsers.map((u) => [u.email, u]));
    let matched = 0;
    const unmatched: string[] = [];
    const matchedPairs: Array<{ userId: string; odooUserId: number }> = [];

    for (const odooUser of odooUsers) {
      if (!odooUser.login) continue;
      const login = odooUser.login;
      const user = userByEmail.get(login);
      if (user) {
        await this.userRepo.update(user.id, {
          odooUserId: odooUser.id,
          odooSyncedAt: new Date(),
        });
        matchedPairs.push({ userId: user.id, odooUserId: odooUser.id });
        matched++;
      } else {
        unmatched.push(login);
      }
    }

    if (matchedPairs.length > 0) {
      const employees = await this.systemRpc.callKw<
        Array<{ id: number; user_id: [number, string] }>
      >(
        'hr.employee',
        'search_read',
        [[['user_id', 'in', matchedPairs.map((p) => p.odooUserId)]]],
        { fields: ['id', 'user_id'] },
      );
      const employeeByOdooUserId = new Map(
        employees.map((e) => [e.user_id[0], e.id]),
      );
      for (const pair of matchedPairs) {
        const employeeId = employeeByOdooUserId.get(pair.odooUserId);
        if (employeeId !== undefined) {
          await this.userRepo.update(pair.userId, {
            odooEmployeeId: employeeId,
          });
        }
      }
    }

    return { matched, unmatched, total: odooUsers.length };
  }

  async getSyncStatus(): Promise<OdooSyncStatusDto> {
    const [clientsWithoutOdooId, usersWithoutOdooId] = await Promise.all([
      this.clientRepo.count({ where: { odooPartnerId: IsNull() } }),
      this.userRepo.count({ where: { odooUserId: IsNull() } }),
    ]);
    return { clientsWithoutOdooId, usersWithoutOdooId };
  }

  async resolvePartnerId(clientId: string): Promise<number | null> {
    const client = await this.clientRepo.findOne({ where: { id: clientId } });
    if (!client) return null;
    if (client.odooPartnerId !== null) return client.odooPartnerId;
    if (!client.taxIdNumber) return null;

    const normalizedVat = client.taxIdNumber.replace(/-/g, '');
    const partners = await this.systemRpc.callKw<OdooPartner[]>(
      'res.partner',
      'search_read',
      [
        [
          ['vat', '=', normalizedVat],
          ['is_company', '=', true],
        ],
      ],
      { fields: ['id', 'vat'], limit: 1 },
    );

    if (partners.length === 0) return null;

    await this.clientRepo.update(clientId, {
      odooPartnerId: partners[0].id,
      odooSyncedAt: new Date(),
    });
    return partners[0].id;
  }

  async resolveUserId(userId: string): Promise<number | null> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) return null;
    if (user.odooUserId !== null) return user.odooUserId;

    const odooUsers = await this.systemRpc.callKw<OdooUser[]>(
      'res.users',
      'search_read',
      [[['login', '=', user.email]]],
      { fields: ['id', 'login'], limit: 1 },
    );

    if (odooUsers.length === 0) return null;

    await this.userRepo.update(userId, {
      odooUserId: odooUsers[0].id,
      odooSyncedAt: new Date(),
    });
    return odooUsers[0].id;
  }

  async resolveEmployeeId(userId: string): Promise<number | null> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) return null;
    if (user.odooEmployeeId !== null) return user.odooEmployeeId;
    if (user.odooUserId === null) return null;

    const employees = await this.systemRpc.callKw<Array<{ id: number }>>(
      'hr.employee',
      'search_read',
      [[['user_id', '=', user.odooUserId]]],
      { fields: ['id'], limit: 1 },
    );

    if (employees.length === 0) return null;

    await this.userRepo.update(userId, {
      odooEmployeeId: employees[0].id,
      odooSyncedAt: new Date(),
    });
    return employees[0].id;
  }

  async resolveSaleLineId(clientId: string): Promise<number | null> {
    const client = await this.clientRepo.findOne({ where: { id: clientId } });
    if (!client) return null;
    if (client.odooSaleLineId !== null) return client.odooSaleLineId;
    if (client.odooPartnerId === null) return null;

    const lines = await this.systemRpc.callKw<Array<{ id: number }>>(
      'sale.order.line',
      'search_read',
      [
        [
          ['order_id.partner_id', '=', client.odooPartnerId],
          ['product_id.name', '=', 'Hora Única'],
          ['order_id.state', 'in', ['sale', 'done']],
        ],
      ],
      { fields: ['id'], limit: 1 },
    );

    if (!Array.isArray(lines) || lines.length === 0) return null;

    await this.clientRepo.update(clientId, {
      odooSaleLineId: lines[0].id,
      odooSyncedAt: new Date(),
    });
    return lines[0].id;
  }

  async getSubscriptionHours(
    partnerIds: number[],
  ): Promise<{ partnerId: number; contracted: number; delivered: number }[]> {
    if (partnerIds.length === 0) return [];

    const lines = await this.systemRpc.callKw<
      Array<{
        id: number;
        product_uom_qty: number;
        qty_delivered: number;
        order_id: [number, string];
      }>
    >(
      'sale.order.line',
      'search_read',
      [
        [
          ['order_id.partner_id', 'in', partnerIds],
          ['product_id.name', 'in', ['Hora Única', 'Hora Única Garantia']],
          ['order_id.state', 'in', ['sale', 'done']],
        ],
      ],
      { fields: ['product_uom_qty', 'qty_delivered', 'order_id'] },
    );

    if (lines.length === 0) return [];

    const orderIds = [...new Set(lines.map((l) => l.order_id[0]))];
    const orders = await this.systemRpc.callKw<
      Array<{ id: number; partner_id: [number, string]; subscription_state: string | false }>
    >(
      'sale.order',
      'read',
      [orderIds],
      { fields: ['partner_id', 'subscription_state'] },
    );

    // Exclude churned or renewed subscriptions; keep active (3_progress) and non-subscription orders
    const activeOrders = new Set(
      orders
        .filter(o => !o.subscription_state || o.subscription_state === '3_progress')
        .map(o => o.id),
    );
    const partnerByOrderId = new Map(orders.map((o) => [o.id, o.partner_id[0]]));

    const totals = new Map<number, { contracted: number; delivered: number }>();
    for (const line of lines) {
      if (!activeOrders.has(line.order_id[0])) continue;
      const partnerId = partnerByOrderId.get(line.order_id[0]);
      if (partnerId === undefined) continue;
      const existing = totals.get(partnerId) ?? { contracted: 0, delivered: 0 };
      totals.set(partnerId, {
        contracted: existing.contracted + line.product_uom_qty,
        delivered: existing.delivered + line.qty_delivered,
      });
    }

    return Array.from(totals.entries()).map(([partnerId, { contracted, delivered }]) => ({
      partnerId,
      contracted,
      delivered,
    }));
  }

  async getClientSubscriptionHours(
    month?: number,
    year?: number,
  ): Promise<ClientSubscriptionHoursDto[]> {
    const clients = await this.clientRepo.find({
      where: { isActive: true, odooPartnerId: Not(IsNull()) },
      select: { id: true, odooPartnerId: true, name: true },
    });

    if (clients.length === 0) return [];

    if (month !== undefined && year !== undefined && !this.isCurrentPeriod(month, year)) {
      // Mes ya cerrado: Odoo resetea qty_delivered el día 1, así que el único
      // dato confiable es el snapshot que guardamos nosotros antes del reset.
      return this.getHistoricalSubscriptionHours(clients, month, year);
    }

    const partnerIds = clients.map((c) => c.odooPartnerId!);
    const contracted = await this.getSubscriptionHours(partnerIds);
    const contractedMap = new Map(contracted.map((h) => [h.partnerId, h.contracted]));
    const deliveredMap  = new Map(contracted.map((h) => [h.partnerId, h.delivered]));

    const partnerToClient = new Map(clients.map((c) => [c.odooPartnerId!, { id: c.id, name: c.name }]));

    return Array.from(partnerToClient.entries())
      .filter(([partnerId]) => contractedMap.has(partnerId))
      .map(([partnerId, client]) => {
        const contractedVal = contractedMap.get(partnerId) ?? 0;
        const deliveredVal  = deliveredMap.get(partnerId) ?? 0;
        return {
          clientId: client.id,
          clientName: client.name,
          contracted: contractedVal,
          delivered:  deliveredVal,
          available:  Math.max(0, contractedVal - deliveredVal),
        };
      });
  }

  private isCurrentPeriod(month: number, year: number): boolean {
    const now = new Date();
    return month === now.getMonth() + 1 && year === now.getFullYear();
  }

  private async getHistoricalSubscriptionHours(
    clients: Pick<Client, 'id' | 'odooPartnerId' | 'name'>[],
    month: number,
    year: number,
  ): Promise<ClientSubscriptionHoursDto[]> {
    const clientIds = clients.map((c) => c.id);
    const snapshots = await this.snapshotRepo.find({
      where: { clientId: In(clientIds), year, month },
    });
    const byClientId = new Map(snapshots.map((s) => [s.clientId, s]));

    return clients.map((c) => {
      const snapshot = byClientId.get(c.id);
      return {
        clientId: c.id,
        clientName: c.name,
        contracted: snapshot?.contracted ?? 0,
        delivered:  snapshot?.delivered ?? 0,
        available:  snapshot?.available ?? 0,
      };
    });
  }

  /** Corre los últimos días del mes, antes de que Odoo resetee qty_delivered
   * el día 1. Es idempotente (upsert por clientId+year+month) para que una
   * corrida posterior en el mismo período pise el snapshot con el valor más
   * reciente, y para que perder una corrida puntual no pierda el mes entero. */
  @Cron('0 23 28-31 * *')
  async snapshotCurrentMonthHours(): Promise<void> {
    try {
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1;

      const hours = await this.getClientSubscriptionHours();
      if (hours.length === 0) return;

      await this.snapshotRepo.upsert(
        hours.map((h) => ({
          clientId: h.clientId,
          year,
          month,
          contracted: h.contracted,
          delivered: h.delivered,
          available: h.available,
          snapshotAt: new Date(),
        })),
        ['clientId', 'year', 'month'],
      );
    } catch (err: unknown) {
      this.logger.error('Snapshot mensual de horas de suscripción falló', err);
    }
  }

  private async logTimesheet(
    odooTicketId: number,
    employeeId: number,
    unitAmount: number,
    description: string,
  ): Promise<void> {
    // Si un cierre anterior imputó las horas y se cortó después (timeout, etapa o DB), el reintento no las duplica.
    // Sin filtrar por horas ni fecha: Odoo redondea y el reintento puede ser otro día.
    const existing = await this.systemRpc.callKw<number>(
      'account.analytic.line',
      'search_count',
      [[['helpdesk_ticket_id', '=', odooTicketId], ['employee_id', '=', employeeId], ['name', '=', description]]],
      {},
    );
    if (existing > 0) {
      this.logger.warn(`Ticket ${odooTicketId}: las horas ya estaban imputadas, no se duplican`);
      return;
    }

    await this.systemRpc.callKw<number>(
      'account.analytic.line',
      'create',
      [
        {
          helpdesk_ticket_id: odooTicketId,
          employee_id: employeeId,
          name: description,
          unit_amount: unitAmount,
          date: new Date().toLocaleDateString('en-CA'),
        },
      ],
      {},
    );
  }

  private async resolveInProgressStageId(): Promise<number> {
    const { helpdeskTeamId: teamId, stageInProgressName } = await this.integrationConfigService.getOdooConfigDecrypted();

    const stages = await this.systemRpc.callKw<Array<{ id: number }>>(
      'helpdesk.stage',
      'search_read',
      [[['team_ids', 'in', [teamId]], ['name', '=', stageInProgressName]]],
      { fields: ['id'], limit: 1 },
    );

    if (stages.length === 0) {
      this.logger.error(`Stage "${stageInProgressName}" no encontrado en Odoo (team_id=${teamId})`);
      throw new ServiceUnavailableException(
        `No se encontró stage "${stageInProgressName}" en Odoo para el equipo configurado`,
      );
    }

    return stages[0].id;
  }

  private async resolveNotDoneStageId(): Promise<number> {
    const { helpdeskTeamId: teamId, stageNotDoneName } = await this.integrationConfigService.getOdooConfigDecrypted();

    const stages = await this.systemRpc.callKw<Array<{ id: number }>>(
      'helpdesk.stage',
      'search_read',
      [[['team_ids', 'in', [teamId]], ['name', '=', stageNotDoneName]]],
      { fields: ['id'], limit: 1 },
    );

    if (stages.length === 0) {
      this.logger.error(`Stage "${stageNotDoneName}" no encontrado en Odoo (team_id=${teamId})`);
      throw new ServiceUnavailableException(
        `No se encontró stage "${stageNotDoneName}" en Odoo para el equipo configurado`,
      );
    }

    return stages[0].id;
  }

  async markTicketNotDone(
    ticketId: number,
    employeeId: number,
    reason: string,
  ): Promise<void> {
    const stageId = await this.resolveNotDoneStageId();
    await this.logTimesheet(ticketId, employeeId, 0, reason);
    await this.systemRpc.callKw<boolean>(
      'helpdesk.ticket',
      'write',
      [[ticketId], { stage_id: stageId }],
      {},
    );
  }

  private async resolveDoneStageId(): Promise<number> {
    const { helpdeskTeamId: teamId, stageDoneName } = await this.integrationConfigService.getOdooConfigDecrypted();

    const stages = await this.systemRpc.callKw<Array<{ id: number }>>(
      'helpdesk.stage',
      'search_read',
      [[['team_ids', 'in', [teamId]], ['name', '=', stageDoneName]]],
      { fields: ['id'], limit: 1 },
    );

    if (stages.length === 0) {
      this.logger.error(`Stage "${stageDoneName}" no encontrado en Odoo (team_id=${teamId})`);
      throw new ServiceUnavailableException(
        `No se encontró stage "${stageDoneName}" en Odoo para el equipo configurado`,
      );
    }

    return stages[0].id;
  }

  async getHelpdeskTags(): Promise<{ id: number; name: string }[]> {
    const tags = await this.systemRpc.callKw<Array<{ id: number; name: string }>>(
      'helpdesk.tag',
      'search_read',
      [[]],
      { fields: ['id', 'name'] },
    );
    return tags.map(t => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name));
  }

  async getHelpdeskTeams(): Promise<{ id: number; name: string }[]> {
    const teams = await this.systemRpc.callKw<Array<{ id: number; name: string }>>(
      'helpdesk.team',
      'search_read',
      [[]],
      { fields: ['id', 'name'] },
    );
    return teams.map(t => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name));
  }

  async getHelpdeskSlas(teamId: number): Promise<{ id: number; name: string; time_hours: number }[]> {
    // helpdesk.sla expone el target como "time" (float, horas hábiles) — no "time_days".
    // Confirmado en vivo contra Odoo: el widget "Time" muestra 144:00, 24:00, etc. (HH:MM de horas).
    const slas = await this.systemRpc.callKw<Array<{ id: number; name: string; time: number }>>(
      'helpdesk.sla',
      'search_read',
      [[['team_id', '=', teamId]]],
      { fields: ['id', 'name', 'time'] },
    );
    return slas
      .map(s => ({ id: s.id, name: s.name, time_hours: s.time }))
      .sort((a, b) => a.time_hours - b.time_hours);
  }

  // Deadline real del ticket (helpdesk.ticket.sla_deadline), ya calculado por Odoo
  // teniendo en cuenta el calendario laboral del equipo — no se reimplementa esa
  // aritmética acá. null si el ticket no tiene SLA aplicable o ya no existe.
  async getTicketSlaDeadline(ticketId: number): Promise<string | null> {
    const tickets = await this.systemRpc.callKw<Array<{ id: number; sla_deadline: string | false }>>(
      'helpdesk.ticket',
      'search_read',
      [[['id', '=', ticketId]]],
      { fields: ['sla_deadline'] },
    );
    const deadline = tickets[0]?.sla_deadline;
    return deadline || null;
  }

  async createExpirationTicket(
    item: ExpirationItemDto,
    infraopsClientId: string,
    helpdeskTeamId: number,
    tagIds: number[],
    taskName?: string | null,
    ticketDescription?: string | null,
  ): Promise<number> {
    if (!helpdeskTeamId) {
      throw new BadRequestException('No hay equipo de Odoo configurado para este tipo de vencimiento');
    }

    const partnerId = await this.resolvePartnerId(infraopsClientId);
    if (partnerId === null) {
      this.logger.warn(`Cliente ${infraopsClientId} sin mapeo en Odoo — omitiendo ticket de vencimiento`);
      throw new BadRequestException(`Cliente ${infraopsClientId} no tiene ID de Odoo`);
    }

    const saleLineId = await this.resolveSaleLineId(infraopsClientId);
    const name = expirationTicketName(item, taskName);
    const customIntro = ticketDescription?.trim() ? plainTextToHtml(ticketDescription) : '';
    const description = `${customIntro}<p>Fecha de vencimiento: <strong>${item.expireDate}</strong></p>`;

    const payload: Record<string, unknown> = {
      team_id: helpdeskTeamId,
      partner_id: partnerId,
      name,
      description,
    };

    if (saleLineId !== null) {
      payload['sale_line_id'] = saleLineId;
    }

    if (tagIds.length > 0) {
      payload['tag_ids'] = [[6, 0, tagIds]];
    }

    const ticketId = await this.systemRpc.callKw<number>(
      'helpdesk.ticket',
      'create',
      [payload],
      {},
    );

    if (!ticketId) {
      throw new ServiceUnavailableException(
        'Odoo devolvió false al crear ticket de vencimiento',
      );
    }

    return ticketId;
  }

  async createDeviationTicket(
    clientId: string,
    helpdeskTeamId: number,
    tagIds: number[],
    name: string,
    description: string,
  ): Promise<number> {
    if (!helpdeskTeamId) {
      throw new BadRequestException('No hay equipo de Soporte configurado en Integraciones');
    }

    const partnerId = await this.resolvePartnerId(clientId);
    if (partnerId === null) {
      throw new BadRequestException(`Cliente ${clientId} no tiene ID de Odoo`);
    }

    const saleLineId = await this.resolveSaleLineId(clientId);

    const payload: Record<string, unknown> = {
      team_id: helpdeskTeamId,
      partner_id: partnerId,
      name,
      description,
    };
    if (saleLineId !== null) {
      payload['sale_line_id'] = saleLineId;
    }
    if (tagIds.length > 0) {
      payload['tag_ids'] = [[6, 0, tagIds]];
    }

    const ticketId = await this.systemRpc.callKw<number>(
      'helpdesk.ticket',
      'create',
      [payload],
      {},
    );

    if (!ticketId) {
      throw new ServiceUnavailableException(
        'Odoo devolvió false al crear ticket de desvío',
      );
    }

    return ticketId;
  }

  async closeTicket(
    odooTicketId: number,
    employeeId: number,
    unitAmount: number,
    taskType: TaskType,
    expirationType?: string | null,
  ): Promise<void> {
    const stageId = await this.resolveDoneStageId();
    const timesheetDescription = await this.resolveTimesheetDescription(taskType, expirationType);
    await this.logTimesheet(odooTicketId, employeeId, unitAmount, timesheetDescription);
    await this.systemRpc.callKw<boolean>(
      'helpdesk.ticket',
      'write',
      [[odooTicketId], { stage_id: stageId }],
      {},
    );
  }

  private async resolveTimesheetDescription(
    taskType: TaskType,
    expirationType?: string | null,
  ): Promise<string> {
    if (taskType === TaskType.EXPIRATION_CONTROL && expirationType) {
      const typeSettings = await this.expirationSettings.get(expirationType as ExpirationType);
      return typeSettings.timesheetDescription?.trim() || TIMESHEET_DESCRIPTION_DEFAULT;
    }
    const config = await this.taskConfigService.findOne(taskType);
    return config?.timesheetDescription ?? TIMESHEET_DESCRIPTION_DEFAULT;
  }

  async createTicket(
    clientId: string,
    technicianId: string,
    taskType: TaskType,
  ): Promise<number> {
    const { helpdeskTeamId: teamId } = await this.integrationConfigService.getOdooConfigDecrypted();

    const partnerId = await this.resolvePartnerId(clientId);
    if (partnerId === null) {
      throw new BadRequestException(`Cliente ${clientId} no tiene ID de Odoo`);
    }

    const technician = await this.technicianRepo.findOne({
      where: { id: technicianId },
      relations: {
        user: true,
      },
    });
    if (!technician) {
      throw new BadRequestException(`Técnico ${technicianId} no encontrado`);
    }
    if (!technician.user) {
      throw new BadRequestException(
        `Técnico ${technicianId} no tiene usuario asociado`,
      );
    }

    const odooUserId = await this.resolveUserId(technician.user.id);
    if (odooUserId === null) {
      throw new BadRequestException(
        `Técnico ${technicianId} no tiene ID de Odoo`,
      );
    }

    const saleLineId = await this.resolveSaleLineId(clientId);
    const meta = TICKET_META[taskType];
    const config = await this.taskConfigService.findOne(taskType);

    const payload: Record<string, unknown> = {
      team_id: teamId,
      partner_id: partnerId,
      user_id: odooUserId,
      name: meta.name,
      description: plainTextToHtml(config?.ticketDescription ?? TICKET_DESCRIPTION_DEFAULTS[taskType]),
    };
    if (saleLineId !== null) {
      payload['sale_line_id'] = saleLineId;
    }
    if (config && config.odooTagIds.length > 0) {
      payload['tag_ids'] = [[6, 0, config.odooTagIds]];
    }

    const inProgressStageId = await this.resolveInProgressStageId();
    payload['stage_id'] = inProgressStageId;

    const ticketId = await this.systemRpc.callKw<number>(
      'helpdesk.ticket',
      'create',
      [payload],
      {},
    );
    if (!ticketId) {
      throw new ServiceUnavailableException(
        'Odoo devolvió false al crear el ticket — verificar sale_line_id y permisos del equipo',
      );
    }
    return ticketId;
  }

  async assignTechnicianToTicket(odooTicketId: number, technicianId: string): Promise<void> {
    const technician = await this.technicianRepo.findOne({
      where: { id: technicianId },
      relations: {
        user: true,
      },
    });
    if (!technician) {
      throw new BadRequestException(`Técnico ${technicianId} no encontrado`);
    }
    if (!technician.user) {
      throw new BadRequestException(`Técnico ${technicianId} no tiene usuario asociado`);
    }

    const odooUserId = await this.resolveUserId(technician.user.id);
    if (odooUserId === null) {
      throw new BadRequestException(`Técnico ${technicianId} no tiene ID de Odoo`);
    }

    await this.systemRpc.callKw<boolean>(
      'helpdesk.ticket',
      'write',
      [[odooTicketId], { user_id: odooUserId }],
      {},
    );
  }

  async postInternalNote(ticketId: number, note: string, technicianUserId: string): Promise<void> {
    const partnerId = await this.resolveUserPartnerId(technicianUserId);
    const kwargs: Record<string, unknown> = {
      body: note,
      message_type: 'comment',
      subtype_xmlid: 'mail.mt_note',
    };
    if (partnerId !== null) kwargs['author_id'] = partnerId;
    await this.systemRpc.callKw('helpdesk.ticket', 'message_post', [[ticketId]], kwargs);
  }

  /** Nota interna del usuario de sistema (sin author_id). */
  async postSystemNote(ticketId: number, note: string): Promise<void> {
    await this.systemRpc.callKw('helpdesk.ticket', 'message_post', [[ticketId]], {
      body: note,
      message_type: 'comment',
      subtype_xmlid: 'mail.mt_note',
    });
  }

  /** Cerrado = stage plegado (fold) o ticket inexistente en Odoo. */
  async getClosedTicketIds(ticketIds: number[]): Promise<number[]> {
    if (ticketIds.length === 0) return [];
    const context = { active_test: false };
    const tickets = (await this.systemRpc.callKw<Array<{ id: number; stage_id: [number, string] | false }>>(
      'helpdesk.ticket', 'search_read', [[['id', 'in', ticketIds]]], { fields: ['id', 'stage_id'], context },
    )) ?? [];
    const found = new Set(tickets.map((t) => t.id));
    const missing = ticketIds.filter((id) => !found.has(id));
    const stageIds = [...new Set(tickets.flatMap((t) => (t.stage_id ? [t.stage_id[0]] : [])))];
    let folded = new Set<number>();
    if (stageIds.length > 0) {
      const stages = (await this.systemRpc.callKw<Array<{ id: number; fold: boolean }>>(
        'helpdesk.stage', 'search_read', [[['id', 'in', stageIds]]], { fields: ['id', 'fold'], context },
      )) ?? [];
      folded = new Set(stages.filter((s) => s.fold).map((s) => s.id));
    }
    const closed = tickets.filter((t) => t.stage_id && folded.has(t.stage_id[0])).map((t) => t.id);
    return [...closed, ...missing];
  }

  private async resolveUserPartnerId(userId: string): Promise<number | null> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user?.odooUserId) return null;
    const results = await this.systemRpc.callKw<Array<{ id: number; partner_id: [number, string] }>>(
      'res.users', 'read', [[user.odooUserId]], { fields: ['partner_id'] },
    );
    return results?.[0]?.partner_id?.[0] ?? null;
  }

  async getActiveServices(
    partnerIds: number[],
  ): Promise<{ partnerId: number; productId: number; productName: string; active: boolean }[]> {
    if (partnerIds.length === 0) return [];

    const lines = await this.systemRpc.callKw<
      Array<{ id: number; product_id: [number, string]; order_id: [number, string] }>
    >(
      'sale.order.line',
      'search_read',
      [
        [
          ['order_id.partner_id', 'in', partnerIds],
          ['order_id.is_subscription', '=', true],
          ['product_id.name', 'not ilike', 'Hora '],
        ],
      ],
      { fields: ['product_id', 'order_id'] },
    );

    if (lines.length === 0) return [];

    const orderIds = [...new Set(lines.map((l) => l.order_id[0]))];
    const orders = await this.systemRpc.callKw<
      Array<{ id: number; partner_id: [number, string]; subscription_state: string }>
    >(
      'sale.order',
      'read',
      [orderIds],
      { fields: ['partner_id', 'subscription_state'] },
    );

    const orderMap = new Map(
      orders.map((o) => [o.id, { partnerId: o.partner_id[0], subscriptionState: o.subscription_state }]),
    );

    return lines.flatMap((line) => {
      const order = orderMap.get(line.order_id[0]);
      if (!order) return [];
      return [{
        partnerId: order.partnerId,
        productId: line.product_id[0],
        productName: line.product_id[1],
        active: order.subscriptionState === '3_progress',
      }];
    });
  }

  async getClientActiveServices(): Promise<ClientActiveServicesDto[]> {
    const clients = await this.clientRepo.find({
      where: { isActive: true, odooPartnerId: Not(IsNull()) },
      select: { id: true, odooPartnerId: true },
    });

    if (clients.length === 0) return [];

    const partnerIds = clients.map((c) => c.odooPartnerId!);
    const rawServices = await this.getActiveServices(partnerIds);

    const partnerToClient = new Map(clients.map((c) => [c.odooPartnerId!, c.id]));

    // Agrupar por clientId → dedupe por productId con active = OR
    const byClient = new Map<string, Map<number, { name: string; active: boolean }>>();
    for (const svc of rawServices) {
      const clientId = partnerToClient.get(svc.partnerId);
      if (!clientId) continue;
      if (!byClient.has(clientId)) byClient.set(clientId, new Map());
      const productMap = byClient.get(clientId)!;
      const existing = productMap.get(svc.productId);
      productMap.set(svc.productId, {
        name: SERVICE_PRODUCT_DISPLAY_NAME_OVERRIDES[svc.productId] ?? svc.productName,
        active: existing ? existing.active || svc.active : svc.active,
      });
    }

    return clients.map((c): ClientActiveServicesDto => {
      const productMap = byClient.get(c.id);
      const services: ClientServiceDto[] = productMap
        ? Array.from(productMap.values()).map((s) => ({ name: s.name, active: s.active }))
        : [];
      return { clientId: c.id, services };
    });
  }
}
