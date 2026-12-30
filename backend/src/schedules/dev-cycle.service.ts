import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, FindOptionsWhere, In, Not, Repository } from 'typeorm';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { Task } from '../tasks/task.entity';
import { NON_CYCLICAL_TASK_TYPES, SchedulesService } from './schedules.service';

export interface DevCycleResultDto {
  /** Tareas borradas o movidas. */
  tasks: number;
}

const dateKey = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Repetir pruebas del ciclo del mes en curso. No toca Odoo ni los vencimientos. */
@Injectable()
export class DevCycleService {
  constructor(
    @InjectRepository(Task) private readonly taskRepo: Repository<Task>,
    private readonly schedules: SchedulesService,
  ) {}

  /** Borra las tareas del mes en curso y del anterior (donde deja moveToPreviousMonth) con sus controles; desvíos e historial caen por FK (CASCADE). */
  async resetCycle(): Promise<DevCycleResultDto> {
    this.assertNotGenerating();
    const tasks = await this.taskRepo.manager.transaction(async (em) => {
      const found = await em.find(Task, {
        where: this.cyclicalTasksSince(1),
        select: { id: true },
      });
      if (found.length === 0) return 0;
      const ids = found.map((t) => t.id);
      await em.delete(MaintenanceLog, { taskId: In(ids) });
      await em.delete(Task, { id: In(ids) });
      return found.length;
    });
    this.schedules.clearGenerationStatus();
    return { tasks };
  }

  /** Simula el cambio de mes: la próxima generación cierra estas tareas como si fueran del mes pasado. */
  async moveToPreviousMonth(): Promise<DevCycleResultDto> {
    this.assertNotGenerating();
    const now = new Date();
    const scheduledDate = dateKey(
      new Date(now.getFullYear(), now.getMonth() - 1, 1),
    );
    const { affected } = await this.taskRepo.update(this.currentMonthTasks(), {
      scheduledDate,
    });
    this.schedules.clearGenerationStatus();
    return { tasks: affected ?? 0 };
  }

  private assertNotGenerating(): void {
    if (this.schedules.getGenerationStatus()?.running) {
      throw new ConflictException(
        'Hay una generación en curso: esperá a que termine',
      );
    }
  }

  private currentMonthTasks(): FindOptionsWhere<Task> {
    return this.cyclicalTasksSince(0);
  }

  /** Tareas cíclicas desde el inicio de hace `monthsBack` meses hasta fin del mes en curso. */
  private cyclicalTasksSince(monthsBack: number): FindOptionsWhere<Task> {
    const now = new Date();
    const first = dateKey(
      new Date(now.getFullYear(), now.getMonth() - monthsBack, 1),
    );
    const last = dateKey(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    return {
      scheduledDate: Between(first, last),
      type: Not(In(NON_CYCLICAL_TASK_TYPES)),
    };
  }
}
