import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import { MaintenanceDeviationStatus } from '../maintenance-deviations/maintenance-deviation-status.enum';
import { MaintenanceDeviation } from '../maintenance-deviations/maintenance-deviation.entity';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { Task } from '../tasks/task.entity';
import { TasksService } from '../tasks/tasks.service';
import { Technician } from '../technicians/technician.entity';
import { TeamMonthDto } from './dto/team-month.dto';
import { buildTeamSheet, TeamSheetInput } from './team-sheet.builder';
import { TeamSheet, TeamTechnician } from './team-sheet.types';

@Injectable()
export class TeamService {
  constructor(
    private readonly tasksService: TasksService,
    @InjectRepository(Task) private readonly taskRepo: Repository<Task>,
    @InjectRepository(MaintenanceLog) private readonly logRepo: Repository<MaintenanceLog>,
    @InjectRepository(MaintenanceDeviation) private readonly deviationRepo: Repository<MaintenanceDeviation>,
    @InjectRepository(Technician) private readonly technicianRepo: Repository<Technician>,
  ) {}

  /** Quienes tienen tareas en el mes, sin mirar el rol: un ADMIN que hace controles también figura. */
  async technicians({ year, month }: TeamMonthDto): Promise<TeamTechnician[]> {
    const tasks = await this.monthTasks({ year, month });
    const found = new Map<string, TeamTechnician>();
    for (const { technician } of tasks) {
      if (technician?.user) found.set(technician.id, this.toTeamTechnician(technician));
    }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  async sheet(technicianId: string, { year, month }: TeamMonthDto): Promise<TeamSheet> {
    const technician = await this.technicianRepo.findOne({ where: { id: technicianId }, relations: { user: true } });
    if (!technician?.user) throw new NotFoundException('Técnico no encontrado');

    const tasks = await this.monthTasks({ technicianId, year, month });
    const body = buildTeamSheet({ tasks, ...(await this.loadDetails(tasks.map((t) => t.id))) });
    return { technician: this.toTeamTechnician(technician), year, month, ...body };
  }

  // Misma consulta que /tasks, sin los vencimientos abiertos de otros meses que esa vista suma al mes en curso.
  private async monthTasks(filters: TeamMonthDto & { technicianId?: string }): Promise<Task[]> {
    const prefix = `${filters.year}-${String(filters.month).padStart(2, '0')}-`;
    return (await this.tasksService.findAll(filters)).filter((t) => t.scheduledDate.startsWith(prefix));
  }

  private async loadDetails(ids: string[]): Promise<Omit<TeamSheetInput, 'tasks'>> {
    if (ids.length === 0) return { payloads: new Map(), reasons: new Map(), deviationTickets: 0 };

    const [reasons, logs, deviationTickets] = await Promise.all([
      this.taskRepo.find({ where: { id: In(ids) }, select: { id: true, docGapReason: true, notDoneReason: true } }),
      this.logRepo.find({ where: { taskId: In(ids) } }),
      this.deviationRepo.count({
        where: { taskId: In(ids), status: MaintenanceDeviationStatus.CONFIRMED, odooTicketId: Not(IsNull()) },
      }),
    ]);
    return {
      payloads: new Map(logs.map((log) => [log.taskId, log.payload])),
      reasons: new Map(reasons.map((t) => [
        t.id, { docGapReason: t.docGapReason ?? null, notDoneReason: t.notDoneReason ?? null },
      ])),
      deviationTickets,
    };
  }

  private toTeamTechnician({ id, user }: Technician): TeamTechnician {
    return { id, name: user.name, avatarUrl: user.avatarPath ? `/avatars/${user.avatarPath}` : null };
  }
}
