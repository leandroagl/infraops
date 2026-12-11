import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Not, Repository } from 'typeorm';
import { promises as dns } from 'dns';
import { isIP } from 'net';
import { Task } from '../tasks/task.entity';
import { TaskType } from '../tasks/task-type.enum';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { VeeamClientConfig } from '../backups/entities/veeam-client-config.entity';
import { VeeamService } from '../integrations/veeam/veeam.service';
import { VeeamCoverage } from '../integrations/veeam/veeam-coverage';
import type { BackupJobStatus } from '../integrations/veeam/dto/veeam-api.dto';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { InfrastructureService } from '../integrations/infradoc/infrastructure.service';
import { InfradocAssetsService } from '../integrations/infradoc/infradoc-assets.service';
import { ClientsService } from '../clients/clients.service';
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
    private readonly assets: InfradocAssetsService,
    private readonly clients: ClientsService,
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
    const infradocVms = [...infra.windowsVMs, ...infra.domainControllers, ...infra.linuxVMs].map((v) => v.name);

    let server: VeeamControlDto['server'] = null;
    let coverage: VeeamCoverage = { version: null, jobs: [] };
    const replicaLastRun = new Map<string, string | null>();
    const serverMissing: string[] = [];

    if (config) {
      server = { host: config.host, port: config.port, version: null, reachable: false, error: null, infradocAssetId: null };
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
      const match = await this.matchServerAsset(task.clientId, config.host);
      if (match === 'missing') serverMissing.push('veeam-server-not-in-infradoc');
      else server = { ...server, infradocAssetId: match };
    }

    const control = buildControl({ coverage: coverage.jobs, infradocVms, vmwareVms, previous, replicaLastRun, now: new Date() });
    return { server, ...control, docMissing: [...control.docMissing, ...serverMissing] };
  }

  /** Asset de InfraDoc cuya IP es la del host Veeam. null = no aplica (cliente interno). */
  private async matchServerAsset(clientId: string, host: string): Promise<number | null | 'missing'> {
    const meta = await this.clients.findClientMeta(clientId);
    if (!meta || meta.isInternal || meta.infradocId === null) return null;
    let ip: string;
    try {
      ip = isIP(host) ? host : (await dns.lookup(host)).address;
    } catch {
      return 'missing';
    }
    const assets = await this.assets.getAssets(meta.infradocId);
    const found = assets.find((a) => a.interface_ip === ip);
    return found ? Number(found.asset_id) : 'missing';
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
