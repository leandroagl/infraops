import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Not, Repository } from 'typeorm';
import { Task } from '../tasks/task.entity';
import { TaskType } from '../tasks/task-type.enum';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { VeeamClientConfig } from '../backups/entities/veeam-client-config.entity';
import { VeeamService } from '../integrations/veeam/veeam.service';
import { VeeamCoverage } from '../integrations/veeam/veeam-coverage';
import type { BackupJobStatus } from '../integrations/veeam/dto/veeam-api.dto';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { InfrastructureService } from '../integrations/infradoc/infrastructure.service';
import { buildControl } from './veeam-control.rules';
import { PreviousVmChoice, VeeamControlDto } from './veeam-control.types';

/**
 * Control mensual VEEAM_BACKUP: cruza la cobertura leída de Veeam con InfraDoc (en vivo), los nombres
 * de VMware del último mantenimiento de servidores y el arrastre del último control Veeam del cliente.
 * Si Veeam no responde, devuelve el control igual (reachable=false) para cargar a mano.
 */
@Injectable()
export class VeeamControlService {
  constructor(
    @InjectRepository(Task) private readonly taskRepo: Repository<Task>,
    @InjectRepository(MaintenanceLog) private readonly logRepo: Repository<MaintenanceLog>,
    @InjectRepository(VeeamClientConfig) private readonly configRepo: Repository<VeeamClientConfig>,
    private readonly veeamService: VeeamService,
    private readonly integrationConfig: IntegrationConfigService,
    private readonly infrastructure: InfrastructureService,
  ) {}

  async getForTask(taskId: string): Promise<VeeamControlDto> {
    const task = await this.taskRepo.findOne({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Tarea no encontrada');
    if (task.type !== TaskType.VEEAM_BACKUP) throw new BadRequestException('La tarea no es de control Veeam');

    const [config, infra, vmwareVms, previous] = await Promise.all([
      this.configRepo.findOne({ where: { clientId: task.clientId, isEnabled: true } }),
      this.infrastructure.getClientInfrastructure(task.clientId),
      this.lastVmwareNames(task),
      this.previousChoices(task),
    ]);
    const infradocAssets = [...infra.windowsVMs, ...infra.domainControllers, ...infra.linuxVMs]
      .map((v) => ({ name: v.name, ip: v.ip ?? null }));
    const infradocVms = infradocAssets.map((v) => v.name);

    let server: VeeamControlDto['server'] = null;
    let coverage: VeeamCoverage = { version: null, jobs: [] };
    const replicaLastRun = new Map<string, string | null>();

    if (config) {
      server = { host: config.host, port: config.port, version: null, reachable: false, error: null };
      try {
        const { username, password } = await this.integrationConfig.getVeeamConfigDecrypted();
        const [cov, statuses] = await Promise.all([
          this.veeamService.getCoverage(config.host, config.port, username, password, monthStartOf(task.scheduledDate)),
          this.veeamService.getJobStatuses(config.host, config.port, username, password).catch((): BackupJobStatus[] => []),
        ]);
        coverage = cov;
        statuses.forEach((s) => replicaLastRun.set(s.jobName, s.lastRunAt));
        server = { ...server, version: cov.version, reachable: true };
      } catch (err) {
        server = { ...server, error: (err as { message?: string })?.message ?? String(err) };
      }
    }

    const control = buildControl({ coverage: coverage.jobs, infradocVms, infradocAssets, vmwareVms, previous, replicaLastRun, now: new Date() });
    return { server, ...control };
  }

  private async lastVmwareNames(task: Task): Promise<string[] | null> {
    const log = await this.logRepo.findOne({
      where: { task: { clientId: task.clientId, type: TaskType.SERVER_HOST_MAINTENANCE, scheduledDate: LessThanOrEqual(task.scheduledDate) } },
      relations: ['task'],
      order: { task: { scheduledDate: 'DESC' } },
    });
    const hosts = (log?.payload as { esxiHosts?: { vmwareCheck?: { vms?: { names?: string[] } } | null }[] } | undefined)?.esxiHosts ?? [];
    const lists = hosts.map((h) => h.vmwareCheck?.vms?.names).filter((n): n is string[] => Array.isArray(n));
    return lists.length ? lists.flat() : null;
  }

  private async previousChoices(task: Task): Promise<PreviousVmChoice[]> {
    const log = await this.logRepo.findOne({
      where: { task: { clientId: task.clientId, type: TaskType.VEEAM_BACKUP, id: Not(task.id), scheduledDate: LessThanOrEqual(task.scheduledDate) } },
      relations: ['task'],
      order: { task: { scheduledDate: 'DESC' } },
    });
    const vms = (log?.payload as { vms?: { vmName: string; coverage: PreviousVmChoice['coverage']; excludedReason?: string | null }[] } | undefined)?.vms ?? [];
    return vms.map((v) => ({ vmName: v.vmName, coverage: v.coverage, excludedReason: v.excludedReason ?? null }));
  }
}

/** Día 1, 00:00 hora local, del mes de una fecha 'YYYY-MM-DD'. */
function monthStartOf(scheduledDate: string): Date {
  const [y, m] = scheduledDate.split('-').map(Number);
  return new Date(y, m - 1, 1);
}
