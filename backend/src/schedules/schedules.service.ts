import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Not, Repository } from 'typeorm';
import { VeeamClientConfig } from '../backups/entities/veeam-client-config.entity';
import { InfrastructureService } from '../integrations/infradoc/infrastructure.service';
import { ClientSchedule } from './client-schedule.entity';
import { RotationConfig, RotationFrequency } from './rotation-config.entity';
import { MONTH_TO_GROUP, ScheduleGroup } from './schedule-group.enum';
import { UpsertClientScheduleDto } from './dto/upsert-client-schedule.dto';
import { SaveRotationConfigDto } from './dto/save-rotation-config.dto';
import { TasksService } from '../tasks/tasks.service';
import { TaskNotApplicableException } from '../tasks/task-not-applicable.exception';
import { TaskType } from '../tasks/task-type.enum';
import { TaskStatus } from '../tasks/task-status.enum';
import { Task } from '../tasks/task.entity';
import { Technician } from '../technicians/technician.entity';
import { TaskConfigService } from '../task-config/task-config.service';

export interface MonthlyPreviewClientDto {
  clientId: string;
  clientName: string;
  technicianId: string | null;
  technicianName: string | null;
}

export interface TaskStatsDto {
  total: number;
  done: number;
  notDone: number;
  clientsWithTasks: number;
}

export interface MonthlyPreviewDto {
  year: number;
  month: number;
  group: ScheduleGroup;
  clients: MonthlyPreviewClientDto[];
  clientsWithoutTechnician: number;
  wasGenerated: boolean;
  taskStats: TaskStatsDto | null;
  taskTypesWithoutTags: TaskType[];
}

/** Tarea del ciclo que no se pudo crear y alguien tiene que corregir. taskType null = todo el cliente. */
export interface GenerationIssueDto {
  clientId: string;
  clientName: string;
  taskType: TaskType | null;
  error: string;
}

/** Avance y resultado de la última generación (total/processed en tareas; total 0 = todavía cerrando el mes anterior). */
export interface GenerationStatusDto {
  year: number;
  month: number;
  running: boolean;
  total: number;
  processed: number;
  tasksCreated: number;
  alreadyExisting: number;
  /** El cliente no tiene ese equipamiento o servicio: no es un error. */
  notApplicable: number;
  issues: GenerationIssueDto[];
  /** La generación se cortó: lo creado queda y se puede completar. */
  error: string | null;
  finishedAt: string | null;
}

/** Clientes del mes con NAS y sin Veeam cargado en Admin → Backups: puede faltar cargarlo o no usar Veeam. */
export interface VeeamGapsDto {
  clients: { clientId: string; clientName: string }[];
  /** Clientes que InfraDoc no pudo leer: no se sabe si les falta. */
  unreadable: number;
}

export interface RotationPreviewDto {
  technicians: Array<{
    technicianId: string;
    name: string;
    clientCount: number;
    clients: string[];
  }>;
}

const V1_TASK_TYPES: TaskType[] = [
  TaskType.SERVER_HOST_MAINTENANCE,
  TaskType.WINDOWS_DOMAIN_MAINTENANCE,
  TaskType.QNAP_MAINTENANCE,
  TaskType.VEEAM_BACKUP,
  TaskType.ROUTER_MAINTENANCE,
  TaskType.AV_CONTROL,
  TaskType.UPS_CONTROL,
];

export const NON_CYCLICAL_TASK_TYPES: TaskType[] = [TaskType.EXPIRATION_CONTROL];

const THROTTLE_MS = 800;

@Injectable()
export class SchedulesService {
  private readonly logger = new Logger(SchedulesService.name);

  constructor(
    @InjectRepository(ClientSchedule)
    private readonly scheduleRepo: Repository<ClientSchedule>,
    @InjectRepository(RotationConfig)
    private readonly rotationRepo: Repository<RotationConfig>,
    @InjectRepository(Task)
    private readonly taskRepo: Repository<Task>,
    @InjectRepository(Technician)
    private readonly techRepo: Repository<Technician>,
    @InjectRepository(VeeamClientConfig)
    private readonly veeamConfigRepo: Repository<VeeamClientConfig>,
    private readonly infrastructure: InfrastructureService,
    private readonly tasksService: TasksService,
    private readonly taskConfigService: TaskConfigService,
  ) {}

  findAll(): Promise<ClientSchedule[]> {
    return this.scheduleRepo.find({
      relations: {
        client: true,
        technician: true,
      },
      order: { client: { name: 'ASC' } },
    });
  }

  async upsert(clientId: string, dto: UpsertClientScheduleDto): Promise<ClientSchedule> {
    let rule = await this.scheduleRepo.findOne({ where: { clientId } });
    if (!rule) {
      rule = this.scheduleRepo.create({ clientId, ...dto });
    } else {
      Object.assign(rule, dto);
    }
    await this.scheduleRepo.save(rule);
    return this.scheduleRepo.findOne({
      where: { clientId },
      relations: {
        client: true,
        technician: {
          user: true,
        },
      },
    }) as Promise<ClientSchedule>;
  }

  async getRotationConfig(): Promise<RotationConfig> {
    const cfg = await this.rotationRepo.findOne({ where: {} });
    if (cfg) return cfg;
    const def = this.rotationRepo.create({
      isActive: false,
      frequency: RotationFrequency.EVERY_GENERATION,
      generationsSinceLastRotation: 0,
    });
    return this.rotationRepo.save(def);
  }

  async saveRotationConfig(dto: SaveRotationConfigDto): Promise<RotationConfig> {
    const cfg = await this.getRotationConfig();
    Object.assign(cfg, dto);
    return this.rotationRepo.save(cfg);
  }

  async previewRotation(): Promise<RotationPreviewDto> {
    const [rules, technicians] = await Promise.all([
      this.scheduleRepo.find({
        where: { isActive: true },
        relations: {
          client: true,
        },
        order: { clientId: 'ASC' },
      }),
      this.techRepo.find({ relations: {
        user: true,
      } }),
    ]);

    if (technicians.length === 0) return { technicians: [] };

    const distributed = this.distributeRoundRobin(rules, technicians);

    return {
      technicians: technicians.map((t) => {
        const assigned = distributed.filter((d) => d.technicianId === t.id);
        return {
          technicianId: t.id,
          name: t.user?.name ?? t.id,
          clientCount: assigned.length,
          clients: assigned.map((d) => (d.client)?.name ?? d.clientId),
        };
      }),
    };
  }

  private distributeRoundRobin(
    rules: ClientSchedule[],
    technicians: Technician[],
  ): Array<{ clientId: string; technicianId: string; client: ClientSchedule['client'] }> {
    if (technicians.length === 0) return [];
    return rules.map((rule, idx) => ({
      clientId: rule.clientId,
      technicianId: technicians[idx % technicians.length].id,
      client: rule.client,
    }));
  }

  private async applyRotationIfNeeded(): Promise<void> {
    const cfg = await this.getRotationConfig();
    if (!cfg.isActive) return;

    if (cfg.frequency === RotationFrequency.EVERY_TWO_GENERATIONS) {
      cfg.generationsSinceLastRotation += 1;
      if (cfg.generationsSinceLastRotation < 2) {
        await this.rotationRepo.save(cfg);
        return;
      }
      cfg.generationsSinceLastRotation = 0;
    }

    const [rules, technicians] = await Promise.all([
      this.scheduleRepo.find({ where: { isActive: true }, order: { clientId: 'ASC' } }),
      this.techRepo.find(),
    ]);

    const distributed = this.distributeRoundRobin(rules, technicians);
    await Promise.all(
      distributed.map((d) =>
        this.scheduleRepo.update({ clientId: d.clientId }, { technicianId: d.technicianId }),
      ),
    );

    await this.rotationRepo.save(cfg);
  }

  async getMonthlyPreview(year: number, month: number): Promise<MonthlyPreviewDto> {
    const group = MONTH_TO_GROUP[month];
    const all = await this.findActiveRules(month);

    const clients: MonthlyPreviewClientDto[] = all.map(r => ({
      clientId: r.clientId,
      clientName: r.client?.name ?? '',
      // Un técnico sin usuario no puede recibir el ticket de Odoo: cuenta como sin asignar.
      technicianId: r.technician?.user ? r.technicianId : null,
      technicianName: r.technician?.user?.name ?? null,
    }));

    const firstDay = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDayNum = new Date(year, month, 0).getDate();
    const lastDay = `${year}-${String(month).padStart(2, '0')}-${String(lastDayNum).padStart(2, '0')}`;

    const tasks = await this.taskRepo.find({
      where: {
        scheduledDate: Between(firstDay, lastDay) as unknown as string,
        type: Not(In(NON_CYCLICAL_TASK_TYPES)),
      },
      select: {
        id: true,
        status: true,
        clientId: true,
      },
    });

    const wasGenerated = tasks.length > 0;
    const taskStats: TaskStatsDto | null = wasGenerated
      ? {
          total: tasks.length,
          done: tasks.filter(
            t => t.status === TaskStatus.DONE || t.status === TaskStatus.ESCALATED,
          ).length,
          notDone: tasks.filter(t => t.status === TaskStatus.NOT_DONE).length,
          clientsWithTasks: new Set(tasks.map(t => t.clientId)).size,
        }
      : null;

    const configs = await this.taskConfigService.findAll();
    const configByType = new Map(configs.map(c => [c.taskType, c]));
    const taskTypesWithoutTags = V1_TASK_TYPES.filter(
      type => (configByType.get(type)?.odooTagIds.length ?? 0) === 0,
    );

    return {
      year,
      month,
      group,
      clients,
      clientsWithoutTechnician: clients.filter(c => !c.technicianId).length,
      wasGenerated,
      taskStats,
      taskTypesWithoutTags,
    };
  }

  private async closeUnfinishedTasksFromPreviousMonth(
    year: number,
    month: number,
  ): Promise<void> {
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear  = month === 1 ? year - 1 : year;
    const pad = (n: number) => String(n).padStart(2, '0');
    const firstDay = `${prevYear}-${pad(prevMonth)}-01`;
    const lastDayNum = new Date(prevYear, prevMonth, 0).getDate();
    const lastDay = `${prevYear}-${pad(prevMonth)}-${pad(lastDayNum)}`;

    const unfinished = await this.taskRepo.find({
      where: [
        {
          scheduledDate: Between(firstDay, lastDay),
          status: TaskStatus.PENDING,
          type: Not(In(NON_CYCLICAL_TASK_TYPES)),
        },
        {
          scheduledDate: Between(firstDay, lastDay),
          status: TaskStatus.IN_PROGRESS,
          type: Not(In(NON_CYCLICAL_TASK_TYPES)),
        },
      ],
      select: {
        id: true,
      },
    });

    for (const task of unfinished) {
      try {
        await this.tasksService.updateStatus(task.id, TaskStatus.NOT_DONE, {
          reason: 'Cierre automático de fin de mes',
        });
      } catch (err) {
        this.logger.warn(
          `No se pudo cerrar tarea ${task.id} automáticamente: ${(err as Error).message}`,
        );
      }
    }
  }

  // El chequeo "existe → skip" no es atómico (no hay unique en tasks): si el cron y el botón
  // manual coinciden, ambos verían la tarea como inexistente y la duplicarían. Se ejecutan en serie.
  private generationQueue: Promise<unknown> = Promise.resolve();

  // En memoria (una sola instancia): si el backend se reinicia se pierde el avance, no las tareas creadas.
  private status: GenerationStatusDto | null = null;

  getGenerationStatus(): GenerationStatusDto | null {
    return this.status && { ...this.status };
  }

  /** Olvida el resultado de la última generación (lo usan las herramientas de desarrollo). */
  clearGenerationStatus(): void {
    this.status = null;
  }

  /** Arranca la generación sin esperarla (tarda minutos por Odoo). Si ya hay una en curso, devuelve esa. */
  startGeneration(year: number, month: number, userId: string): GenerationStatusDto {
    if (!this.status?.running) {
      this.status = this.newStatus(year, month);
      this.generateMonth(year, month, userId, this.status).catch((err: Error) => {
        this.logger.error(`Generación de ${year}-${month} cortada: ${err.message}`);
      });
    }
    return { ...this.status };
  }

  /** userId = quien generó el ciclo: sus tickets quedan registrados como CYCLE a su nombre. */
  generateMonth(
    year: number, month: number, userId: string, status = this.newStatus(year, month),
  ): Promise<GenerationStatusDto> {
    const run = this.generationQueue.then(() => this.runGenerateMonth(status, userId));
    this.generationQueue = run.catch(() => undefined);
    return run;
  }

  private newStatus(year: number, month: number): GenerationStatusDto {
    return {
      year, month, running: true, total: 0, processed: 0, tasksCreated: 0, alreadyExisting: 0, notApplicable: 0,
      issues: [], error: null, finishedAt: null,
    };
  }

  private async runGenerateMonth(status: GenerationStatusDto, userId: string): Promise<GenerationStatusDto> {
    try {
      await this.createCycleTasks(status, userId);
    } catch (err) {
      status.error = (err as Error).message;
      throw err;
    } finally {
      status.running = false;
      status.finishedAt = new Date().toISOString();
    }
    return status;
  }

  private async createCycleTasks(status: GenerationStatusDto, userId: string): Promise<void> {
    const { year, month } = status;
    const firstDay = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDayNum = new Date(year, month, 0).getDate();
    const lastDay    = `${year}-${String(month).padStart(2, '0')}-${String(lastDayNum).padStart(2, '0')}`;

    await this.closeUnfinishedTasksFromPreviousMonth(year, month);

    // Completar un ciclo ya empezado no cuenta como otra generación: no vuelve a rotar técnicos.
    const alreadyStarted = await this.taskRepo.existsBy({
      scheduledDate: Between(firstDay, lastDay),
      type: Not(In(NON_CYCLICAL_TASK_TYPES)),
    });
    if (!alreadyStarted) await this.applyRotationIfNeeded();

    const rules = await this.findActiveRules(month);
    status.total = rules.length * V1_TASK_TYPES.length;

    for (const rule of rules) {
      const clientName = rule.client?.name ?? rule.clientId;
      if (!rule.technicianId || !rule.technician?.user) {
        const error = rule.technicianId ? 'El técnico asignado no tiene usuario' : 'Sin técnico asignado';
        status.processed += V1_TASK_TYPES.length;
        status.issues.push({ clientId: rule.clientId, clientName, taskType: null, error });
        continue;
      }

      for (const type of V1_TASK_TYPES) {
        const exists = await this.taskRepo.findOne({
          where: {
            clientId: rule.clientId,
            type,
            scheduledDate: Between(firstDay, lastDay) as unknown as string,
          },
        });

        if (exists) {
          status.alreadyExisting++;
          status.processed++;
          continue;
        }

        try {
          await this.tasksService.create(
            { clientId: rule.clientId, technicianId: rule.technicianId, type, scheduledDate: firstDay },
            { userId, source: 'CYCLE' },
          );
          status.tasksCreated++;
          status.processed++;
          await new Promise(r => setTimeout(r, THROTTLE_MS));
        } catch (err) {
          status.processed++;
          if (err instanceof TaskNotApplicableException) {
            status.notApplicable++;
          } else {
            const error = (err as Error).message;
            this.logger.error(`Error generando ${type} para ${rule.clientId}: ${error}`);
            status.issues.push({ clientId: rule.clientId, clientName, taskType: type, error });
          }
        }
      }
    }
  }

  /** Reglas del grupo del mes, sin clientes archivados. */
  private findActiveRules(month: number): Promise<ClientSchedule[]> {
    return this.scheduleRepo.find({
      where: { isActive: true, scheduleGroup: MONTH_TO_GROUP[month], client: { isActive: true } },
      relations: { client: true, technician: { user: true } },
    });
  }

  async getVeeamGaps(month: number): Promise<VeeamGapsDto> {
    const [rules, configs] = await Promise.all([
      this.findActiveRules(month),
      this.veeamConfigRepo.find({ select: { clientId: true } }),
    ]);
    const withVeeam = new Set(configs.map((c) => c.clientId));
    const candidates = rules.filter((r) => !withVeeam.has(r.clientId));
    const reads = await Promise.allSettled(
      candidates.map((r) => this.infrastructure.getClientInfrastructure(r.clientId)),
    );
    const clients = candidates
      .filter((_, i) => {
        const read = reads[i];
        return read.status === 'fulfilled' && read.value.nas.length > 0;
      })
      .map((r) => ({ clientId: r.clientId, clientName: r.client?.name ?? r.clientId }));
    return { clients, unreadable: reads.filter((r) => r.status === 'rejected').length };
  }
}
