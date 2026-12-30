import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Not, Repository } from 'typeorm';
import { Task } from '../tasks/task.entity';
import { TaskType } from '../tasks/task-type.enum';
import { MaintenanceLog } from '../maintenance-logs/maintenance-log.entity';
import { VeeamClientConfig } from '../backups/entities/veeam-client-config.entity';
import { VeeamService } from '../integrations/veeam/veeam.service';
import { VeeamJobCoverage } from '../integrations/veeam/veeam-coverage';
import type { BackupJobStatus } from '../integrations/veeam/dto/veeam-api.dto';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { InfrastructureService } from '../integrations/infradoc/infrastructure.service';
import { VmwareService } from '../integrations/vmware/vmware.service';
import { classifyUrls } from '../integrations/infradoc/server-doc/server-doc.rules';
import type { InfraAssetDto } from '../integrations/infradoc/dto/client-infrastructure.dto';
import { buildControl, classifyVeeamError, restoreCycle } from './veeam-control.rules';
import type { VeeamRestoreTest } from '../maintenance-logs/log-item.interface';
import { ControlHost, ControlServer, PreviousVmChoice, VeeamControlDto } from './veeam-control.types';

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
    private readonly vmware: VmwareService,
  ) {}

  async getForTask(taskId: string): Promise<VeeamControlDto> {
    const task = await this.taskRepo.findOne({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Tarea no encontrada');
    if (task.type !== TaskType.VEEAM_BACKUP) throw new BadRequestException('La tarea no es de control Veeam');

    const [configs, infra, serverLog, previous, restore] = await Promise.all([
      this.configRepo.find({ where: { clientId: task.clientId }, order: { port: 'ASC' } }),
      this.infrastructure.getClientInfrastructure(task.clientId),
      this.lastServerLog(task),
      this.previousChoices(task),
      this.restoreHistory(task),
    ]);
    // ESXi en vivo, en paralelo con Veeam (no rechaza: cae al último mantenimiento de servidores).
    const hostsRead = this.readHosts(infra.esxiHosts ?? [], serverLog);
    const infradocAssets = [...infra.windowsVMs, ...infra.domainControllers, ...infra.linuxVMs]
      .map((v) => ({ name: v.name, ip: v.ip ?? null }));
    const infradocVms = infradocAssets.map((v) => v.name);

    // Cada servidor por separado: el que no responde (o está apagado en Admin) no frena a los demás.
    const monthStart = monthStartOf(task.scheduledDate);
    const reads = await Promise.all(configs.map((c) => this.readServer(c, monthStart)));
    const servers = reads.map((r) => r.server);
    const coverageJobs = reads.flatMap((r) => r.jobs);
    const replicaLastRun = new Map(reads.flatMap((r) => [...r.replicaLastRun]));

    const hosts = await hostsRead;
    const known = hosts.filter((h) => h.source !== 'none');
    const vmwareVms = known.length ? known.flatMap((h) => h.vms) : null;

    const control = buildControl({
      coverage: coverageJobs, infradocVms, infradocAssets, vmwareVms, previous, replicaLastRun, now: new Date(),
      serverDown: servers.some((s) => !s.reachable),
    });
    return { servers, hosts, infradocVms, restore, ...control };
  }

  private async readServer(config: VeeamClientConfig, monthStart: Date): Promise<{
    server: ControlServer; jobs: VeeamJobCoverage[]; replicaLastRun: Map<string, string | null>;
  }> {
    const key = `VEEAM:${config.id}`;
    const base: ControlServer = { key, host: config.host, port: config.port, version: null, reachable: false, error: null, errorKind: null };
    if (!config.isEnabled) return { server: { ...base, errorKind: 'disabled' }, jobs: [], replicaLastRun: new Map() };
    try {
      const { username, password } = await this.integrationConfig.getVeeamConfigDecrypted();
      const [cov, statuses] = await Promise.all([
        this.veeamService.getCoverage(config.host, config.port, username, password, monthStart),
        this.veeamService.getJobStatuses(config.host, config.port, username, password).catch((): BackupJobStatus[] => []),
      ]);
      return {
        server: { ...base, version: cov.version, reachable: true },
        jobs: cov.jobs.map((j) => ({ ...j, serverKey: key })),
        replicaLastRun: new Map(statuses.map((s) => [`${key}|${s.jobName}`, s.lastRunAt])),
      };
    } catch (err) {
      return {
        server: { ...base, error: (err as { message?: string })?.message ?? String(err), errorKind: classifyVeeamError(err) },
        jobs: [],
        replicaLastRun: new Map(),
      };
    }
  }

  /**
   * VMs de cada host ESXi: health check en vivo por la URL de VMware de InfraDoc (344–348); si no hay URL
   * o no responde, las del último mantenimiento de servidores de ese host.
   */
  private async readHosts(esxiHosts: InfraAssetDto[], serverLog: MaintenanceLog | null): Promise<ControlHost[]> {
    const payload = serverLog?.payload as { esxiHosts?: { assetId: number; vmwareCheck?: { vms?: { names?: string[] } } | null }[] } | undefined;
    const logged = new Map((payload?.esxiHosts ?? []).map((h) => [h.assetId, h.vmwareCheck?.vms?.names]));
    const loggedAt = serverLog?.registeredAt ? new Date(serverLog.registeredAt).toISOString() : null;
    return Promise.all(esxiHosts.map(async (h): Promise<ControlHost> => {
      const fallback = (): ControlHost => {
        const names = logged.get(h.assetId);
        return Array.isArray(names)
          ? { name: h.name, source: 'log', at: loggedAt, vms: names }
          : { name: h.name, source: 'none', at: null, vms: [] };
      };
      const url = classifyUrls(h.uri1, h.uri2).vmwareUrl;
      if (!url) return fallback();
      try {
        const result = await this.vmware.runHealthCheck(`${new URL(url.url).hostname}:${url.port}`, ESXI_TIMEOUT_MS);
        return { name: h.name, source: 'live', at: new Date().toISOString(), vms: result.vms.names ?? [] };
      } catch {
        return fallback();
      }
    }));
  }

  private async lastServerLog(task: Task): Promise<MaintenanceLog | null> {
    return this.logRepo.findOne({
      where: { task: { clientId: task.clientId, type: TaskType.SERVER_HOST_MAINTENANCE, scheduledDate: LessThanOrEqual(task.scheduledDate) } },
      relations: {
        task: true,
      },
      order: { task: { scheduledDate: 'DESC' } },
    });
  }

  /** Historial de pruebas de restore del cliente (logs Veeam anteriores, hasta 3 años). */
  private async restoreHistory(task: Task) {
    const logs = await this.logRepo.find({
      where: { task: { clientId: task.clientId, type: TaskType.VEEAM_BACKUP, id: Not(task.id), scheduledDate: LessThanOrEqual(task.scheduledDate) } },
      relations: {
        task: true,
      },
      order: { task: { scheduledDate: 'DESC' } },
      take: 36,
    });
    return restoreCycle(logs.map((l) => ({
      at: l.task.scheduledDate,
      test: (l.payload as { restoreTest?: VeeamRestoreTest } | undefined)?.restoreTest,
    })));
  }

  private async previousChoices(task: Task): Promise<PreviousVmChoice[]> {
    const log = await this.logRepo.findOne({
      where: { task: { clientId: task.clientId, type: TaskType.VEEAM_BACKUP, id: Not(task.id), scheduledDate: LessThanOrEqual(task.scheduledDate) } },
      relations: {
        task: true,
      },
      order: { task: { scheduledDate: 'DESC' } },
    });
    const vms = (log?.payload as { vms?: { vmName: string; coverage: PreviousVmChoice['coverage']; excludedReason?: string | null }[] } | undefined)?.vms ?? [];
    return vms.map((v) => ({ vmName: v.vmName, coverage: v.coverage, excludedReason: v.excludedReason ?? null }));
  }
}

/** Un ESXi lento no frena el drawer: pasado esto se usan sus VMs del último mantenimiento de servidores. */
const ESXI_TIMEOUT_MS = 10_000;

/** Día 1, 00:00 hora local, del mes de una fecha 'YYYY-MM-DD'. */
function monthStartOf(scheduledDate: string): Date {
  const [y, m] = scheduledDate.split('-').map(Number);
  return new Date(y, m - 1, 1);
}
