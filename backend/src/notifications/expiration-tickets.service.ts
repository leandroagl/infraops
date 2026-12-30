import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { NotificationsService } from './notifications.service';
import { ExpirationTicket } from './expiration-ticket.entity';
import { ExpirationItemDto, ExpirationDetailDto } from './dto/expiration-item.dto';
import { OdooService, expirationTicketName } from '../integrations/odoo/odoo.service';
import { TicketActor, TicketLogService } from '../ticket-log/ticket-log.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { ExpirationSettingsService } from '../expiration-settings/expiration-settings.service';
import { Client } from '../clients/client.entity';
import { TasksService } from '../tasks/tasks.service';
import { TaskType } from '../tasks/task-type.enum';
import { AppNotificationsService } from '../app-notifications/app-notifications.service';

type TypeConfigEntry = {
  enabled: boolean;
  helpdeskTeamId: number | null;
  daysAhead: number;
  tagIds: number[];
  taskName?: string | null;
  defaultTimeMinutes?: number | null;
  ticketDescription?: string | null;
  timesheetDescription?: string | null;
};

@Injectable()
export class ExpirationTicketsService {
  private readonly logger = new Logger(ExpirationTicketsService.name);

  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly odooService: OdooService,
    private readonly integrationConfigService: IntegrationConfigService,
    @InjectRepository(ExpirationTicket)
    private readonly ticketRepo: Repository<ExpirationTicket>,
    @InjectRepository(Client)
    private readonly clientRepo: Repository<Client>,
    private readonly tasksService: TasksService,
    private readonly appNotificationsService: AppNotificationsService,
    private readonly expirationSettings: ExpirationSettingsService,
    private readonly ticketLog: TicketLogService,
  ) {}

  async getExpirationsWithTickets(days?: number): Promise<ExpirationItemDto[]> {
    const items = await this.notificationsService.getExpirations(days);
    if (items.length === 0) return items;

    const rows = await this.ticketRepo.find();
    const byKey = new Map(
      rows.map((r) => [this.key(r.type, r.sourceId, r.expireDate), r]),
    );

    return items.map((item) => {
      const row = byKey.get(this.key(item.type, item.sourceId, item.expireDate));
      return row?.odooTicketId != null
        ? { ...item, odooTicketId: row.odooTicketId }
        : item;
    });
  }

  async getExpirationByTaskId(taskId: string): Promise<ExpirationDetailDto | null> {
    const row = await this.ticketRepo.findOne({ where: { taskId } });
    if (!row) return null;

    // Los datos vivos de InfraDoc son un enriquecimiento: si InfraDoc no responde, el detalle
    // igual debe salir (el tiempo estimado viene de la config local y habilita trabajar la tarea).
    let liveItem: ExpirationItemDto | undefined;
    try {
      const items = await this.notificationsService.getExpirations();
      liveItem = items.find((i) => i.type === row.type && i.sourceId === row.sourceId);
    } catch (err) {
      this.logger.warn(`No se pudo leer InfraDoc para el detalle de la tarea ${taskId}: ${(err as Error).message}`);
    }

    const typeSettings = await this.expirationSettings.get(row.type);

    let slaDaysUntil: number | null = null;
    if (row.odooTicketId != null) {
      try {
        const deadline = await this.odooService.getTicketSlaDeadline(row.odooTicketId);
        if (deadline) slaDaysUntil = this.daysBetweenNowAnd(deadline);
      } catch {
        slaDaysUntil = null;
      }
    }

    return {
      type: row.type,
      sourceId: row.sourceId,
      expireDate: row.expireDate,
      clientId: row.clientId,
      clientName: liveItem?.clientName ?? null,
      itemName: liveItem?.itemName ?? null,
      make: liveItem?.make,
      model: liveItem?.model,
      serial: liveItem?.serial,
      daysUntil: liveItem?.daysUntil ?? null,
      odooTicketId: row.odooTicketId,
      defaultTimeMinutes: typeSettings.defaultTimeMinutes,
      slaDaysUntil,
    };
  }

  private daysBetweenNowAnd(datetime: string): number {
    const target = new Date(datetime.replace(' ', 'T') + 'Z');
    target.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / 86_400_000);
  }

  private warnDuplicate(item: ExpirationItemDto, odooTicketId: number): void {
    this.logger.warn(
      `Doble apertura de ${item.type}/${item.sourceId}: el ticket Odoo ${odooTicketId} pudo quedar duplicado, revisar en Odoo`,
    );
  }

  // Apertura manual desde Monitoreo: un solo vencimiento, sin importar si el tipo está habilitado
  // para el cron. Equipo y tags del tipo; si el tipo no tiene equipo, el de Soporte.
  // 409 si el vencimiento ya tiene ticket (fila con odooTicketId); reusa una fila pre-sembrada.
  async createTicketForItem(item: ExpirationItemDto, actor: TicketActor): Promise<number> {
    const existing = await this.ticketRepo.findOne({
      where: { type: item.type, sourceId: item.sourceId, expireDate: item.expireDate },
    });
    if (existing?.odooTicketId != null) {
      throw new ConflictException('Este vencimiento ya tiene un ticket de Odoo asociado');
    }

    const client = await this.clientRepo.findOne({ where: { infradocId: item.clientId, isActive: true } });
    if (!client) throw new BadRequestException('El cliente no está vinculado en InfraOps');

    const typeCfg = await this.expirationSettings.get(item.type);
    const teamId = typeCfg.helpdeskTeamId
      ?? (await this.integrationConfigService.getOdooConfigDecrypted()).supportHelpdeskTeamId
      ?? null;
    if (!teamId) throw new BadRequestException('No hay equipo de Odoo configurado para Vencimientos');

    const cfg: TypeConfigEntry = { ...typeCfg, helpdeskTeamId: teamId };
    return this.createTicketWithTask(item, client.id, cfg, actor, existing?.id);
  }

  // Crea el ticket en Odoo, persiste (o actualiza) la fila de expiration_tickets y
  // crea la Task asociada. Si existingRowId viene informado, actualiza esa fila
  // (backlog pre-sembrado) en vez de insertar una nueva.
  private async createTicketWithTask(
    item: ExpirationItemDto,
    clientId: string,
    cfg: TypeConfigEntry,
    actor: TicketActor,
    existingRowId?: string,
  ): Promise<number> {
    const odooTicketId = await this.odooService.createExpirationTicket(
      item, clientId, cfg.helpdeskTeamId!, cfg.tagIds, cfg.taskName, cfg.ticketDescription,
    );

    try {
      await this.appNotificationsService.create('EXPIRATION_TICKET_CREATED', {
        clientName: item.clientName,
        expirationType: item.type,
        itemName: item.itemName,
        daysUntil: item.daysUntil,
        odooTicketId,
      });
    } catch (err: unknown) {
      this.logger.error(
        `Notificación fallida para ticket ${odooTicketId}: ${(err as Error).message}`,
      );
    }

    let ticketRowId: string;
    if (existingRowId) {
      // Condicional: si otro request ya completó esta fila, no se pisa su ticket.
      const res = await this.ticketRepo.update({ id: existingRowId, odooTicketId: IsNull() }, { odooTicketId });
      if (res.affected === 0) {
        this.warnDuplicate(item, odooTicketId);
        throw new ConflictException('Este vencimiento ya tiene un ticket de Odoo asociado');
      }
      ticketRowId = existingRowId;
    } else {
      try {
        const saved = await this.ticketRepo.save({
          type: item.type,
          sourceId: item.sourceId,
          expireDate: item.expireDate,
          clientId,
          odooTicketId,
        });
        ticketRowId = saved.id;
      } catch (err: unknown) {
        if ((err as { code?: string }).code === '23505') {
          this.warnDuplicate(item, odooTicketId);
          throw new ConflictException('Este vencimiento ya tiene un ticket de Odoo asociado');
        }
        throw err;
      }
    }

    let taskId: string | null = null;
    try {
      const task = await this.tasksService.createFromExistingTicket({
        clientId,
        type: TaskType.EXPIRATION_CONTROL,
        odooTicketId,
        scheduledDate: new Date().toISOString().slice(0, 10),
        expirationType: item.type,
      });
      taskId = task.id;
      await this.ticketRepo.update(ticketRowId, { taskId: task.id });
    } catch (err: unknown) {
      this.logger.error(
        `Ticket ${odooTicketId} creado pero falló crear la Task asociada: ${(err as Error).message}`,
      );
    }

    this.ticketLog.record({
      odooTicketId,
      source: 'EXPIRATION',
      trigger: actor.trigger,
      userId: actor.trigger === 'MANUAL' ? actor.userId : null,
      clientId,
      title: expirationTicketName(item, cfg.taskName),
      sourceRef: taskId,
    });

    return odooTicketId;
  }

  private key(type: string, sourceId: string, expireDate: string): string {
    return `${type}|${sourceId}|${expireDate}`;
  }
}
