import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Task } from '../tasks/task.entity';
import { TaskStatus } from '../tasks/task-status.enum';
import { User } from '../users/user.entity';
import { MaintenanceDeviationEvaluatorService } from '../maintenance-deviations/maintenance-deviation-evaluator.service';
import { CreateLogDto } from './dto/create-log.dto';
import { DocStartDto } from './dto/doc-start.dto';
import { UpdateLogDto } from './dto/update-log.dto';
import { MaintenanceLog } from './maintenance-log.entity';
import { docGapCountOf } from './doc-gap-count';

const OPEN_STATUSES = [TaskStatus.PENDING, TaskStatus.IN_PROGRESS];

export interface DocStartResult {
  docGapStart: number | null;
}

@Injectable()
export class MaintenanceLogsService {
  constructor(
    @InjectRepository(MaintenanceLog)
    private readonly logRepository: Repository<MaintenanceLog>,
    @InjectRepository(Task)
    private readonly taskRepository: Repository<Task>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly deviationEvaluator: MaintenanceDeviationEvaluatorService,
  ) {}

  async create(
    taskId: string,
    dto: CreateLogDto,
    userId: string,
  ): Promise<MaintenanceLog> {
    const task = await this.taskRepository.findOne({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Tarea no encontrada');

    const existing = await this.logRepository.findOne({ where: { taskId } });
    if (existing)
      throw new ConflictException('Esta tarea ya tiene un log registrado');

    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    if (!user.technicianId)
      throw new ForbiddenException('El usuario no tiene perfil técnico');

    const log = this.logRepository.create({
      taskId,
      technicianId: user.technicianId,
      payload: dto.payload,
      notes: dto.notes ?? null,
    });
    const saved = await this.logRepository.save(log);
    await this.syncDocGapCount(task, dto.payload);
    const loaded = await this.loadLog(saved.id);
    await this.deviationEvaluator.evaluate(loaded, task);
    return loaded;
  }

  async findByTaskId(taskId: string): Promise<MaintenanceLog> {
    const task = await this.taskRepository.findOne({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Tarea no encontrada');

    const log = await this.logRepository.findOne({
      where: { taskId },
      relations: {
        task: true,
        technician: true,
      },
    });
    if (!log) throw new NotFoundException('Esta tarea no tiene log registrado');
    return log;
  }

  async update(taskId: string, dto: UpdateLogDto): Promise<MaintenanceLog> {
    if (Object.keys(dto).length === 0) {
      throw new BadRequestException(
        'Se debe proveer al menos un campo para actualizar',
      );
    }

    const task = await this.taskRepository.findOne({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Tarea no encontrada');

    const log = await this.logRepository.findOne({ where: { taskId } });
    if (!log) throw new NotFoundException('Esta tarea no tiene log registrado');

    const updateData: Partial<MaintenanceLog> = {};
    if (dto.payload !== undefined) updateData.payload = dto.payload;
    if (dto.notes !== undefined) updateData.notes = dto.notes;

    await this.logRepository.update(log.id, updateData);
    if (dto.payload !== undefined) await this.syncDocGapCount(task, dto.payload);
    const loaded = await this.loadLog(log.id);
    if (dto.payload !== undefined) {
      await this.deviationEvaluator.evaluate(loaded, task);
    }
    return loaded;
  }

  /** Lo que faltaba en la ficha de InfraDoc al abrir la tarea. */
  async recordDocStart(taskId: string, dto: DocStartDto): Promise<DocStartResult> {
    const task = await this.taskRepository.findOne({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Tarea no encontrada');
    if (dto.type !== task.type) throw new BadRequestException('El tipo no coincide con el de la tarea');

    const count = docGapCountOf(dto);
    if (!Number.isInteger(count)) return { docGapStart: task.docGapStart };
    return { docGapStart: await this.raiseDocGapStart(task, count as number) };
  }

  // Solo pisa el conteo si el payload trae control de documentación.
  private async syncDocGapCount(task: Task, payload: unknown): Promise<void> {
    const docGapCount = docGapCountOf(payload);
    if (docGapCount === null) return;
    await this.taskRepository.update(task.id, { docGapCount });
    // Un 0 al guardar no dice si había algo al empezar: el inicio queda sin dato.
    if (docGapCount > 0) await this.raiseDocGapStart(task, docGapCount);
  }

  /**
   * doc_gap_start = máximo de faltantes visto con la tarea abierta. Sube si aparecen después de abrir
   * (ej. VMs que detecta el control ESXi); que se completen no lo baja.
   */
  private async raiseDocGapStart(task: Task, count: number): Promise<number | null> {
    if (!OPEN_STATUSES.includes(task.status)) return task.docGapStart;
    if (task.docGapStart !== null && task.docGapStart >= count) return task.docGapStart;
    await this.taskRepository.update({ id: task.id, status: In(OPEN_STATUSES) }, { docGapStart: count });
    return count;
  }

  private async loadLog(id: string): Promise<MaintenanceLog> {
    const log = await this.logRepository.findOne({
      where: { id },
      relations: {
        task: true,
        technician: true,
      },
    });
    if (!log) throw new NotFoundException('Log no encontrado');
    return log;
  }
}
