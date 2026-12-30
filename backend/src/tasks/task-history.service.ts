import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TaskHistory } from './task-history.entity';
import { TaskStatus } from './task-status.enum';

/** Registra los cambios ya guardados de una tarea. No bloquea ni rompe al caller: un error de DB queda en el log. */
@Injectable()
export class TaskHistoryService {
  private readonly logger = new Logger(TaskHistoryService.name);

  constructor(
    @InjectRepository(TaskHistory)
    private readonly repo: Repository<TaskHistory>,
  ) {}

  /** userId null = automático. */
  statusChanged(taskId: string, fromStatus: TaskStatus, toStatus: TaskStatus, userId: string | null): void {
    this.record({ taskId, kind: 'STATUS', fromStatus, toStatus, userId });
  }

  technicianChanged(
    taskId: string, fromTechnicianId: string | null, toTechnicianId: string, userId: string | null,
  ): void {
    this.record({ taskId, kind: 'TECHNICIAN', fromTechnicianId, toTechnicianId, userId });
  }

  private record(entry: Partial<TaskHistory> & Pick<TaskHistory, 'taskId' | 'kind'>): void {
    this.repo.insert(entry).catch((err: unknown) => {
      this.logger.error(
        `No se pudo registrar el historial de la tarea ${entry.taskId} (${entry.kind}): ${err instanceof Error ? err.message : String(err)}`,
      );
    });
  }
}
