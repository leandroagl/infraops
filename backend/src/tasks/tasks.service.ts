import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, IsNull, MoreThan, Repository } from 'typeorm';
import { VeeamClientConfig } from '../backups/entities/veeam-client-config.entity';
import { Client } from '../clients/client.entity';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { Technician } from '../technicians/technician.entity';
import { OdooService, ticketNameFor } from '../integrations/odoo/odoo.service';
import { TicketLogService } from '../ticket-log/ticket-log.service';
import { InfrastructureService } from '../integrations/infradoc/infrastructure.service';
import { InfradocSoftwareService } from '../integrations/infradoc/infradoc-software.service';
import { ClientInfrastructureDto } from '../integrations/infradoc/dto/client-infrastructure.dto';
import { TaskConfigService } from '../task-config/task-config.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { FilterTasksDto } from './dto/filter-tasks.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TaskNotApplicableException } from './task-not-applicable.exception';
import { TaskStatus } from './task-status.enum';
import { TaskType } from './task-type.enum';
import { Task } from './task.entity';
import { TaskHistoryService } from './task-history.service';

const INFRA_ERROR_MESSAGES: Partial<Record<TaskType, string>> = {
  [TaskType.SERVER_HOST_MAINTENANCE]:    'El cliente no tiene servidores ESXi/BMC registrados en InfraDoc',
  [TaskType.WINDOWS_DOMAIN_MAINTENANCE]: 'El cliente no tiene VMs Windows ni controladores de dominio en InfraDoc',
  [TaskType.ROUTER_MAINTENANCE]:         'El cliente no tiene routers/firewalls registrados en InfraDoc',
  [TaskType.QNAP_MAINTENANCE]:           'El cliente no tiene dispositivos NAS/QNAP registrados en InfraDoc',
  [TaskType.VEEAM_BACKUP]:               'El cliente no tiene servidores Veeam cargados en Admin → Backups',
  [TaskType.AV_CONTROL]:                 'El cliente no tiene licencias de antivirus (Security Software) en InfraDoc',
  [TaskType.UPS_CONTROL]:                'El cliente no tiene equipos UPS registrados en InfraDoc',
};

const AUTO_CLOSE_REASON = 'Cierre automático de fin de mes';

const OPEN_STATUSES: TaskStatus[] = [TaskStatus.PENDING, TaskStatus.IN_PROGRESS];

const VALID_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  [TaskStatus.PENDING]: [TaskStatus.IN_PROGRESS, TaskStatus.NOT_DONE],
  [TaskStatus.IN_PROGRESS]: [
    TaskStatus.DONE,
    TaskStatus.ESCALATED,
    TaskStatus.NOT_DONE,
  ],
  [TaskStatus.DONE]: [],
  [TaskStatus.ESCALATED]: [],
  [TaskStatus.NOT_DONE]: [],
};

/** Quién crea la tarea (y su ticket): una tarea suelta (TASK) o la generación del ciclo (CYCLE). */
export interface TaskCreationActor {
  userId: string;
  source: 'TASK' | 'CYCLE';
}

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  private readonly INFRA_REQUIREMENTS: Partial<Record<TaskType, (i: ClientInfrastructureDto) => boolean>> = {
    [TaskType.SERVER_HOST_MAINTENANCE]:    (i) => i.esxiHosts.length > 0,
    [TaskType.WINDOWS_DOMAIN_MAINTENANCE]: (i) => i.windowsVMs.length > 0 || i.domainControllers.length > 0,
    [TaskType.ROUTER_MAINTENANCE]:         (i) => i.routers.length > 0,
    [TaskType.QNAP_MAINTENANCE]:           (i) => i.nas.length > 0,
  };

  constructor(
    @InjectRepository(Task)
    private readonly taskRepository: Repository<Task>,
    @InjectRepository(Client)
    private readonly clientRepository: Repository<Client>,
    @InjectRepository(Technician)
    private readonly technicianRepository: Repository<Technician>,
    @InjectRepository(MaintenanceLog)
    private readonly logRepository: Repository<MaintenanceLog>,
    @InjectRepository(VeeamClientConfig)
    private readonly veeamConfigRepository: Repository<VeeamClientConfig>,
    private readonly odooService: OdooService,
    private readonly infrastructureService: InfrastructureService,
    private readonly infradocSoftwareService: InfradocSoftwareService,
    private readonly taskConfigService: TaskConfigService,
    private readonly ticketLog: TicketLogService,
    private readonly history: TaskHistoryService,
  ) {}

  async findAll(filters: FilterTasksDto): Promise<Task[]> {
    const baseWhere: Record<string, unknown> = {};
    if (filters.status) baseWhere['status'] = filters.status;
    if (filters.clientId) baseWhere['clientId'] = filters.clientId;
    if (filters.unassigned) {
      baseWhere['technicianId'] = IsNull();
    } else if (filters.technicianId) {
      baseWhere['technicianId'] = filters.technicianId;
    }
    if (filters.type) baseWhere['type'] = filters.type;
    // El chip "doc incompleta" solo existe en tareas cerradas: el filtro respeta lo mismo.
    if (filters.docIncomplete) {
      baseWhere['docGapCount'] = MoreThan(0);
      baseWhere['status'] = In([TaskStatus.DONE, TaskStatus.ESCALATED]);
    }

    let where: Record<string, unknown> | Record<string, unknown>[] = baseWhere;

    if (filters.year && filters.month) {
      const y = filters.year;
      const m = String(filters.month).padStart(2, '0');
      const lastDay = new Date(y, filters.month, 0).getDate();
      const scheduledDate = Between(`${y}-${m}-01`, `${y}-${m}-${String(lastDay).padStart(2, '0')}`);
      const monthWhere = { ...baseWhere, scheduledDate };

      const typeAllowsExpiration = !filters.type || filters.type === TaskType.EXPIRATION_CONTROL;
      const statusAllowsOpen = !filters.status || OPEN_STATUSES.includes(filters.status);
      const now = new Date();
      const isCurrentMonth = filters.year === now.getFullYear() && filters.month === now.getMonth() + 1;

      // La rama "todas las EXPIRATION_CONTROL abiertas, sin filtro de fecha" solo suma en la
      // vista del mes calendario actual (para que un vencimiento pendiente siga visible aunque
      // no haya sido creado este mes). En cualquier otro mes se filtra por scheduledDate como
      // el resto de los tipos, para no reinyectar el mismo vencimiento abierto en todo el histórico.
      if (typeAllowsExpiration && statusAllowsOpen && isCurrentMonth) {
        where = [
          monthWhere,
          {
            ...baseWhere,
            type: TaskType.EXPIRATION_CONTROL,
            status: filters.status ?? In(OPEN_STATUSES),
          },
        ];
      } else {
        where = monthWhere;
      }
    }

    const tasks = await this.taskRepository.find({
      where,
      relations: {
        client: true,
        technician: {
          user: true,
        },
      },
      order: { scheduledDate: 'ASC' },
    });

    const taskIds = tasks.map(t => t.id);
    const logs = taskIds.length
      ? await this.logRepository.find({ where: { taskId: In(taskIds) }, select: {
      taskId: true,
      notes: true,
    } })
      : [];
    const notesMap = new Map(logs.map(l => [l.taskId, l.notes]));

    return tasks.map(t => {
      const task = this.withAvatarUrl(t);
      (task as any).notes = notesMap.get(t.id) ?? null;
      return task;
    });
  }

  /**
   * Crea la tarea con su ticket de Odoo y lo registra en el log de tickets.
   * actor.source: TASK = tarea suelta, CYCLE = generación del ciclo mensual.
   */
  async create(dto: CreateTaskDto, actor: TaskCreationActor): Promise<Task> {
    const client = await this.clientRepository.findOne({
      where: { id: dto.clientId },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');

    const technician = await this.technicianRepository.findOne({
      where: { id: dto.technicianId },
    });
    if (!technician) throw new NotFoundException('Técnico no encontrado');

    await this.validateTagConfig(dto.type);
    await this.validateInfrastructure(client, dto.type);

    const odooTicketId = await this.odooService.createTicket(
      dto.clientId,
      dto.technicianId,
      dto.type,
    );

    const task = this.taskRepository.create({
      clientId: dto.clientId,
      technicianId: dto.technicianId,
      type: dto.type,
      scheduledDate: dto.scheduledDate,
      odooTicketId,
    });
    const saved = await this.taskRepository.save(task);
    if (odooTicketId != null) {
      this.ticketLog.record({
        odooTicketId,
        source: actor.source,
        trigger: 'MANUAL',
        userId: actor.userId,
        clientId: dto.clientId,
        title: ticketNameFor(dto.type),
        sourceRef: saved.id,
      });
    }
    return this.loadTask(saved.id);
  }

  async createFromExistingTicket(params: {
    clientId: string;
    type: TaskType;
    odooTicketId: number;
    scheduledDate: string;
    expirationType?: string | null;
  }): Promise<Task> {
    const client = await this.clientRepository.findOne({
      where: { id: params.clientId },
    });
    if (!client) throw new NotFoundException('Cliente no encontrado');

    const task = this.taskRepository.create({
      clientId: params.clientId,
      technicianId: null,
      type: params.type,
      scheduledDate: params.scheduledDate,
      odooTicketId: params.odooTicketId,
      expirationType: params.expirationType ?? null,
    });
    const saved = await this.taskRepository.save(task);
    return this.loadTask(saved.id);
  }

  /** userId = quien hace el cambio, para el historial. */
  async update(id: string, dto: UpdateTaskDto, userId: string | null = null): Promise<Task> {
    if (Object.keys(dto).length === 0) {
      throw new BadRequestException(
        'Se debe proveer al menos un campo para actualizar',
      );
    }

    const task = await this.taskRepository.findOne({ where: { id } });
    if (!task) throw new NotFoundException('Tarea no encontrada');

    // El técnico de una tarea cerrada es quien la cerró: la ficha de Equipo se apoya en eso.
    if (dto.technicianId !== undefined && dto.technicianId !== task.technicianId && !OPEN_STATUSES.includes(task.status)) {
      throw new BadRequestException('No se puede reasignar una tarea cerrada');
    }

    if (dto.technicianId !== undefined) {
      const technician = await this.technicianRepository.findOne({
        where: { id: dto.technicianId },
      });
      if (!technician) throw new NotFoundException('Técnico no encontrado');
    }

    const updates: Partial<Task> = {};
    if (dto.technicianId !== undefined) updates.technicianId = dto.technicianId;
    if (dto.scheduledDate !== undefined)
      updates.scheduledDate = dto.scheduledDate;
    if (dto.odooTicketId !== undefined) updates.odooTicketId = dto.odooTicketId;

    await this.taskRepository.update(id, updates);

    if (dto.technicianId !== undefined && dto.technicianId !== task.technicianId) {
      this.history.technicianChanged(id, task.technicianId, dto.technicianId, userId);
    }

    if (dto.technicianId !== undefined && task.odooTicketId !== null) {
      await this.odooService.assignTechnicianToTicket(task.odooTicketId, dto.technicianId);
    }

    return this.loadTask(id);
  }

  async updateStatus(
    id: string,
    newStatus: TaskStatus,
    options: { timeSpentMinutes?: number; reason?: string; docGapReason?: string; userId?: string } = {},
  ): Promise<Task> {
    const task = await this.taskRepository.findOne({
      where: { id },
      relations: {
        technician: {
          user: true,
        },
      },
    });
    if (!task) throw new NotFoundException('Tarea no encontrada');

    // NOT_DONE no requiere técnico: el cierre automático de fin de mes cierra también
    // tareas que nunca se asignaron.
    if (task.technicianId === null && newStatus !== TaskStatus.PENDING && newStatus !== TaskStatus.NOT_DONE) {
      throw new BadRequestException('Asigná un técnico antes de continuar');
    }

    const allowed = VALID_TRANSITIONS[task.status];
    if (!allowed.includes(newStatus)) {
      throw new BadRequestException(
        `Transición inválida: ${task.status} → ${newStatus}`,
      );
    }

    const isTerminal = VALID_TRANSITIONS[newStatus].length === 0;
    const completedDate = isTerminal ? new Date() : null;
    const notDoneReason = options.reason ?? AUTO_CLOSE_REASON;

    if (newStatus === TaskStatus.NOT_DONE && task.odooTicketId !== null) {
      const userId = task.technician?.user?.id;
      if (!userId)
        throw new BadRequestException('La tarea no tiene técnico con usuario asociado');

      const employeeId = await this.odooService.resolveEmployeeId(userId);
      if (employeeId === null)
        throw new BadRequestException('El técnico no tiene odooEmployeeId sincronizado');

      await this.odooService.markTicketNotDone(task.odooTicketId, employeeId, notDoneReason);
    }

    if (newStatus === TaskStatus.DONE && task.odooTicketId !== null) {
      const userId = task.technician?.user?.id;
      if (!userId)
        throw new BadRequestException('La tarea no tiene técnico con usuario asociado');

      const employeeId = await this.odooService.resolveEmployeeId(userId);
      if (employeeId === null)
        throw new BadRequestException('El técnico no tiene odooEmployeeId sincronizado');

      if (!options.timeSpentMinutes)
        throw new BadRequestException('Se requiere timeSpentMinutes para marcar una tarea como DONE');

      const unitAmount = options.timeSpentMinutes / 60;
      await this.odooService.closeTicket(task.odooTicketId, employeeId, unitAmount, task.type, task.expirationType);
    }

    const updates: Partial<Task> = { status: newStatus, completedDate };
    if (newStatus === TaskStatus.NOT_DONE) updates.notDoneReason = notDoneReason;
    if (newStatus === TaskStatus.DONE && (task.docGapCount ?? 0) > 0) {
      updates.docGapReason = options.docGapReason?.trim() || null;
    }
    if (isTerminal && completedDate && task.type === TaskType.EXPIRATION_CONTROL) {
      // Refechar al mes en que se resolvió, no al mes en que se creó el ticket —
      // así el histórico por mes muestra el vencimiento donde efectivamente se cerró.
      const y = completedDate.getFullYear();
      const m = String(completedDate.getMonth() + 1).padStart(2, '0');
      updates.scheduledDate = `${y}-${m}-01`;
    }

    await this.taskRepository.update(id, updates);
    this.history.statusChanged(id, task.status, newStatus, options.userId ?? null);

    if (newStatus === TaskStatus.DONE && task.odooTicketId !== null) {
      const log = await this.logRepository.findOne({ where: { taskId: id } });
      const userId = task.technician?.user?.id;
      if (log?.notes && userId) {
        try {
          await this.odooService.postInternalNote(task.odooTicketId, log.notes, userId);
        } catch (err) {
          this.logger.warn(`No se pudo postear nota interna en Odoo: ${(err as Error).message}`);
        }
      }
    }

    return this.loadTask(id);
  }

  private async validateTagConfig(type: TaskType): Promise<void> {
    const config = await this.taskConfigService.findOne(type);
    if (!config || config.odooTagIds.length === 0) {
      throw new BadRequestException(
        `El tipo de tarea ${type} no tiene tags de Odoo configurados`,
      );
    }
  }

  private async validateInfrastructure(client: Client, type: TaskType): Promise<void> {
    if (type === TaskType.AV_CONTROL) {
      await this.validateSecurityLicenses(client);
      return;
    }

    // Cuenta también un servidor deshabilitado: es como se cargan los Veeam viejos sin API (control manual).
    if (type === TaskType.VEEAM_BACKUP) {
      if (!(await this.veeamConfigRepository.existsBy({ clientId: client.id }))) {
        throw new TaskNotApplicableException(INFRA_ERROR_MESSAGES[TaskType.VEEAM_BACKUP]);
      }
      return;
    }

    // Los UPS tienen tipo de asset propio en InfraDoc y su propio lector.
    if (type === TaskType.UPS_CONTROL) {
      const ups = await this.infrastructureService.getUpsAssets(client.id);
      if (ups.length === 0) {
        throw new TaskNotApplicableException(INFRA_ERROR_MESSAGES[TaskType.UPS_CONTROL]);
      }
      return;
    }

    const predicate = this.INFRA_REQUIREMENTS[type];
    if (!predicate) return;

    const infra = await this.infrastructureService.getClientInfrastructure(client.id);
    if (!predicate(infra)) {
      throw new TaskNotApplicableException(INFRA_ERROR_MESSAGES[type]);
    }
  }

  // Las licencias viven en /software/ de InfraDoc, no en los assets que trae
  // getClientInfrastructure: por eso AV_CONTROL se valida aparte.
  private async validateSecurityLicenses(client: Client): Promise<void> {
    const licenses = client.infradocId === null
      ? []
      : await this.infradocSoftwareService.getSecurityLicenses(client.infradocId);
    if (licenses.length === 0) {
      throw new TaskNotApplicableException(INFRA_ERROR_MESSAGES[TaskType.AV_CONTROL]);
    }
  }

  private async loadTask(id: string): Promise<Task> {
    const task = await this.taskRepository.findOne({
      where: { id },
      relations: {
        client: true,
        technician: {
          user: true,
        },
      },
    });
    if (!task) throw new NotFoundException('Tarea no encontrada');
    const log = await this.logRepository.findOne({ where: { taskId: id }, select: {
      taskId: true,
      notes: true,
    } });
    const result = this.withAvatarUrl(task);
    (result as any).notes = log?.notes ?? null;
    return result;
  }

  private withAvatarUrl(task: Task): Task {
    if (task.technician?.user) {
      (task.technician.user as any).avatarUrl =
        task.technician.user.avatarPath ? `/avatars/${task.technician.user.avatarPath}` : null;
    }
    return task;
  }
}
