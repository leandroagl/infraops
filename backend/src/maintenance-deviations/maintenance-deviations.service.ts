import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { getDeviationSignals } from '../maintenance-logs/deviation-signals/deviation-signals.registry';
import { Task } from '../tasks/task.entity';
import { TicketLogService } from '../ticket-log/ticket-log.service';
import { OdooService } from '../integrations/odoo/odoo.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { plainTextToHtml } from '../task-config/plain-text-to-html';
import {
  DEFAULT_DEVIATION_TICKET_DESCRIPTION,
  DEFAULT_DEVIATION_TICKET_TITLE,
  DEVIATION_TASK_TYPE_LABELS,
  DeviationTemplateVars,
  renderDeviationTemplate,
} from '../deviation-rules/deviation-ticket-defaults';
import { MaintenanceDeviation } from './maintenance-deviation.entity';
import { MaintenanceDeviationStatus } from './maintenance-deviation-status.enum';

@Injectable()
export class MaintenanceDeviationsService {
  constructor(
    @InjectRepository(MaintenanceDeviation)
    private readonly repo: Repository<MaintenanceDeviation>,
    @InjectRepository(Task)
    private readonly taskRepo: Repository<Task>,
    private readonly odooService: OdooService,
    private readonly integrationConfigService: IntegrationConfigService,
    private readonly ticketLog: TicketLogService,
  ) {}

  findByTaskId(taskId: string): Promise<MaintenanceDeviation[]> {
    return this.repo.find({ where: { taskId }, order: { detectedAt: 'DESC' } });
  }

  findByTaskIds(taskIds: string[]): Promise<MaintenanceDeviation[]> {
    if (taskIds.length === 0) return Promise.resolve([]);
    return this.repo.find({ where: { taskId: In(taskIds) } });
  }

  async updateStatus(
    id: string,
    status: MaintenanceDeviationStatus,
    userId: string,
  ): Promise<MaintenanceDeviation> {
    const deviation = await this.repo.findOne({ where: { id } });
    if (!deviation) throw new NotFoundException('Desvío no encontrado');
    if (deviation.status !== MaintenanceDeviationStatus.PENDING) {
      throw new ConflictException('Este desvío ya fue resuelto');
    }

    if (status === MaintenanceDeviationStatus.CONFIRMED) {
      return this.confirm(deviation, userId);
    }
    if (status === MaintenanceDeviationStatus.DISMISSED) {
      deviation.status = MaintenanceDeviationStatus.DISMISSED;
      deviation.resolvedAt = new Date();
      deviation.resolvedByUserId = userId;
      return this.repo.save(deviation);
    }
    throw new BadRequestException(`Status inválido: ${status}`);
  }

  private async confirm(
    deviation: MaintenanceDeviation,
    userId: string,
  ): Promise<MaintenanceDeviation> {
    const task = await this.taskRepo.findOne({ where: { id: deviation.taskId }, relations: {
      client: true,
    } });
    if (!task) throw new NotFoundException('Tarea no encontrada');

    const { supportHelpdeskTeamId } = await this.integrationConfigService.getOdooConfigDecrypted();
    if (!supportHelpdeskTeamId) {
      throw new BadRequestException('Configurá el equipo de Soporte en Integraciones');
    }

    const label =
      getDeviationSignals(deviation.taskType).find((s) => s.key === deviation.signalKey)?.label ??
      deviation.signalKey;
    const value =
      deviation.detectedValueBoolean !== null
        ? (deviation.detectedValueBoolean ? 'Sí' : 'No')
        : String(deviation.detectedValueNumber ?? '');
    const threshold = deviation.thresholdNumber !== null ? String(deviation.thresholdNumber) : '';
    const vars: DeviationTemplateVars = {
      cliente: task.client?.name ?? '',
      tipo: DEVIATION_TASK_TYPE_LABELS[deviation.taskType] ?? deviation.taskType,
      'señal': label,
      valor: value,
      umbral: threshold,
    };

    const title = renderDeviationTemplate(deviation.ticketTitle ?? DEFAULT_DEVIATION_TICKET_TITLE, vars);
    const description = plainTextToHtml(
      renderDeviationTemplate(deviation.ticketDescription ?? DEFAULT_DEVIATION_TICKET_DESCRIPTION, vars),
    );

    const odooTicketId = await this.odooService.createDeviationTicket(
      task.clientId,
      supportHelpdeskTeamId,
      deviation.tagIds,
      title,
      description,
    );

    this.ticketLog.record({
      odooTicketId,
      source: 'DEVIATION',
      trigger: 'MANUAL',
      userId,
      clientId: task.clientId,
      title,
      sourceRef: task.id,
    });

    deviation.status = MaintenanceDeviationStatus.CONFIRMED;
    deviation.odooTicketId = odooTicketId;
    deviation.resolvedAt = new Date();
    deviation.resolvedByUserId = userId;
    return this.repo.save(deviation);
  }
}
