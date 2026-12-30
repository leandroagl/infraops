import { BadGatewayException, BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { VeeamClientConfig } from './entities/veeam-client-config.entity';
import { VeeamDailySnapshot } from './entities/veeam-daily-snapshot.entity';
import { JetbackupJobConfig } from './entities/jetbackup-job-config.entity';
import { AcronisPlanConfig } from './entities/acronis-plan-config.entity';
import { VeeamService } from '../integrations/veeam/veeam.service';
import { JetbackupService } from '../integrations/jetbackup/jetbackup.service';
import { AcronisService } from '../integrations/acronis/acronis.service';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import type { BackupJobStatus } from '../integrations/veeam/dto/veeam-api.dto';
import { BACKUP_STALE_HOURS, type BackupProvider } from './backup-provider';
import type { BackupJobStatusDto, JobResult } from './dto/backup-status.dto';
import type {
  CreateVeeamConfigDto,
  UpdateVeeamConfigDto,
  VeeamClientConfigResponseDto,
  TestConnectionResultDto,
} from './dto/veeam-config.dto';
import type {
  AvailableJetbackupJobDto,
  CreateJetbackupConfigsDto,
  JetbackupJobConfigResponseDto,
  UpdateJetbackupConfigDto,
} from './dto/jetbackup-config.dto';
import type {
  AcronisPlanConfigResponseDto,
  AvailableAcronisPlansDto,
  CreateAcronisConfigsDto,
  UpdateAcronisConfigDto,
} from './dto/acronis-config.dto';
import type { BackupSourceDto, ClientBackupStatusDto, ClientStatus } from './dto/backup-status.dto';
import { classifyVeeamError } from '../integrations/veeam/veeam-errors';

export type BackupConfigResponseDto =
  VeeamClientConfigResponseDto | JetbackupJobConfigResponseDto | AcronisPlanConfigResponseDto;

// Todo lo configurado para un cliente: un servidor Veeam (opcional), N jobs de JetBackup y N planes de Acronis.
interface ClientSources {
  clientId: string;
  clientName: string;
  /** Puede haber más de un servidor Veeam por cliente (ej. 47Street). */
  veeam: VeeamClientConfig[];
  jetbackup: JetbackupJobConfig[];
  acronis: AcronisPlanConfig[];
}

@Injectable()
export class BackupsService {
  private readonly logger = new Logger(BackupsService.name);

  constructor(
    @InjectRepository(VeeamClientConfig) private readonly configRepo: Repository<VeeamClientConfig>,
    @InjectRepository(VeeamDailySnapshot) private readonly snapshotRepo: Repository<VeeamDailySnapshot>,
    @InjectRepository(JetbackupJobConfig) private readonly jetbackupRepo: Repository<JetbackupJobConfig>,
    @InjectRepository(AcronisPlanConfig) private readonly acronisRepo: Repository<AcronisPlanConfig>,
    private readonly veeamService: VeeamService,
    private readonly jetbackupService: JetbackupService,
    private readonly acronisService: AcronisService,
    private readonly integrationConfigSvc: IntegrationConfigService,
  ) {}

  private toResponseDto(c: VeeamClientConfig): VeeamClientConfigResponseDto {
    return {
      provider: 'VEEAM',
      id: c.id,
      clientId: c.clientId,
      clientName: c.clientName,
      host: c.host,
      port: c.port,
      isEnabled: c.isEnabled,
      lastConnectedAt: c.lastConnectedAt?.toISOString() ?? null,
    };
  }

  private toJetbackupResponseDto(c: JetbackupJobConfig): JetbackupJobConfigResponseDto {
    return {
      provider: 'JETBACKUP',
      id: c.id,
      clientId: c.clientId,
      clientName: c.clientName,
      jobId: c.jobId,
      jobName: c.jobName,
      isEnabled: c.isEnabled,
    };
  }

  private toAcronisResponseDto(c: AcronisPlanConfig): AcronisPlanConfigResponseDto {
    return {
      provider: 'ACRONIS',
      id: c.id,
      clientId: c.clientId,
      clientName: c.clientName,
      policyId: c.policyId,
      policyName: c.policyName,
      tenantName: c.tenantName,
      isEnabled: c.isEnabled,
    };
  }

  private deriveClientStatus(jobs: Pick<BackupJobStatus, 'lastResult'>[]): ClientStatus {
    if (!jobs.some(j => j.lastResult !== null)) return 'no_data';
    if (jobs.some(j => j.lastResult === 'Failed')) return 'crit';
    if (jobs.some(j => j.lastResult === 'Warning')) return 'warn';
    return 'ok';
  }

  private buildStatus(
    clientId: string, clientName: string, jobs: BackupJobStatusDto[],
    extra: { lastReadAt: string; hasRunningJob: boolean; isSnapshot?: boolean; sources?: BackupSourceDto[]; status?: ClientStatus },
  ): ClientBackupStatusDto {
    return {
      clientId,
      clientName,
      status: extra.status ?? this.deriveClientStatus(jobs),
      totalJobs: jobs.length,
      okCount: jobs.filter(j => j.lastResult === 'Success').length,
      warnCount: jobs.filter(j => j.lastResult === 'Warning').length,
      critCount: jobs.filter(j => j.lastResult === 'Failed').length,
      hasRunningJob: extra.hasRunningJob,
      lastReadAt: extra.lastReadAt,
      jobs,
      ...(extra.sources ? { sources: extra.sources } : {}),
      ...(extra.isSnapshot ? { isSnapshot: true } : {}),
    };
  }

  private groupSources(
    veeams: VeeamClientConfig[], jets: JetbackupJobConfig[], acronis: AcronisPlanConfig[] = [],
  ): ClientSources[] {
    const byClient = new Map<string, ClientSources>();
    const entry = (clientId: string, clientName: string): ClientSources => {
      let s = byClient.get(clientId);
      if (!s) {
        s = { clientId, clientName, veeam: [], jetbackup: [], acronis: [] };
        byClient.set(clientId, s);
      }
      return s;
    };
    for (const v of veeams) entry(v.clientId, v.clientName).veeam.push(v);
    for (const j of jets) entry(j.clientId, j.clientName).jetbackup.push(j);
    for (const a of acronis) entry(a.clientId, a.clientName).acronis.push(a);
    return [...byClient.values()];
  }

  private async loadAllSources(): Promise<ClientSources[]> {
    const [veeams, jets, acronis] = await Promise.all([
      this.configRepo.find(), this.jetbackupRepo.find(), this.acronisRepo.find(),
    ]);
    return this.groupSources(veeams, jets, acronis);
  }

  private hasEnabledSource(s: ClientSources): boolean {
    return s.veeam.some(v => v.isEnabled) || s.jetbackup.some(j => j.isEnabled) || s.acronis.some(a => a.isEnabled);
  }

  private persistSnapshot(clientId: string, provider: BackupProvider, jobs: BackupJobStatus[]): void {
    this.saveSnapshot(clientId, provider, jobs).catch(err =>
      this.logger.warn(`No se pudo guardar el snapshot (${provider}, clientId=${clientId}): ${(err as Error).message}`),
    );
  }

  private async fetchVeeamJobs(config: VeeamClientConfig): Promise<BackupJobStatusDto[]> {
    const { username, password } = await this.integrationConfigSvc.getVeeamConfigDecrypted();
    const jobs = await this.veeamService.getJobStatuses(config.host, config.port, username, password);
    this.persistSnapshot(config.clientId, 'VEEAM', jobs);
    return jobs.map(j => ({ ...j, provider: 'VEEAM' as const, sourceKey: `VEEAM:${config.id}` }));
  }

  private async fetchJetbackupJobs(configs: JetbackupJobConfig[]): Promise<BackupJobStatusDto[]> {
    const conn = await this.integrationConfigSvc.getJetbackupConfigDecrypted();
    const jobs = await this.jetbackupService.getJobStatuses(
      conn, configs.map(c => ({ jobId: c.jobId, jobName: c.jobName })),
    );
    this.persistSnapshot(configs[0].clientId, 'JETBACKUP', jobs);
    return jobs.map(j => ({ ...j, provider: 'JETBACKUP' as const, sourceKey: 'JETBACKUP' }));
  }

  private async fetchAcronisJobs(configs: AcronisPlanConfig[]): Promise<BackupJobStatusDto[]> {
    const conn = await this.integrationConfigSvc.getAcronisConfigDecrypted();
    const jobs = await this.acronisService.getJobStatuses(
      conn, configs.map(c => ({ policyId: c.policyId, policyName: c.policyName })),
    );
    this.persistSnapshot(configs[0].clientId, 'ACRONIS', jobs);
    return jobs.map(j => ({ ...j, provider: 'ACRONIS' as const, sourceKey: 'ACRONIS' }));
  }

  // Cada fuente (servidor Veeam, JetBackup, Acronis) se lee por separado. Si falla alguna, el cliente figura
  // como desconectado en lugar de mostrar un "ok" parcial que oculte el ambiente caído, pero conserva los jobs
  // de las que respondieron y el error de la caída (Monitoreo los agrupa por fuente).
  private async statusFor(s: ClientSources): Promise<ClientBackupStatusDto> {
    const reads: { source: Omit<BackupSourceDto, 'reachable' | 'error' | 'errorKind'>; jobs: Promise<BackupJobStatusDto[]> }[] = [];
    for (const v of s.veeam.filter(c => c.isEnabled)) {
      reads.push({ source: { key: `VEEAM:${v.id}`, provider: 'VEEAM', host: v.host, port: v.port }, jobs: this.fetchVeeamJobs(v) });
    }
    const enabledJets = s.jetbackup.filter(j => j.isEnabled);
    if (enabledJets.length) {
      reads.push({ source: { key: 'JETBACKUP', provider: 'JETBACKUP', host: null, port: null }, jobs: this.fetchJetbackupJobs(enabledJets) });
    }
    const enabledAcronis = s.acronis.filter(a => a.isEnabled);
    if (enabledAcronis.length) {
      reads.push({ source: { key: 'ACRONIS', provider: 'ACRONIS', host: null, port: null }, jobs: this.fetchAcronisJobs(enabledAcronis) });
    }

    const settled = await Promise.allSettled(reads.map(r => r.jobs));
    const jobs: BackupJobStatusDto[] = [];
    const sources: BackupSourceDto[] = reads.map((r, i) => {
      const res = settled[i];
      if (res.status === 'fulfilled') {
        jobs.push(...res.value);
        return { ...r.source, reachable: true, error: null, errorKind: null };
      }
      const err = res.reason as { message?: string } | undefined;
      return {
        ...r.source,
        reachable: false,
        error: err?.message ?? String(res.reason),
        errorKind: r.source.provider === 'VEEAM' ? classifyVeeamError(res.reason) : null,
      };
    });
    return this.buildStatus(s.clientId, s.clientName, jobs, {
      lastReadAt: new Date().toISOString(),
      hasRunningJob: jobs.some(j => j.isRunning),
      sources,
      ...(sources.some(src => !src.reachable) ? { status: 'disconnected' as const } : {}),
    });
  }

  private async loadClientSources(clientId: string): Promise<ClientSources> {
    const [veeams, jets, acronis] = await Promise.all([
      this.configRepo.find({ where: { clientId } }),
      this.jetbackupRepo.find({ where: { clientId } }),
      this.acronisRepo.find({ where: { clientId } }),
    ]);
    if (!veeams.length && !jets.length && !acronis.length) throw new NotFoundException('Config not found');
    return this.groupSources(veeams, jets, acronis)[0];
  }

  async getClientStatus(clientId: string): Promise<ClientBackupStatusDto> {
    const sources = await this.loadClientSources(clientId);
    if (!this.hasEnabledSource(sources)) return this.disconnectedDto(sources.clientId, sources.clientName);
    return this.statusFor(sources);
  }

  /** Clientes con alguna fuente de backup habilitada: los que Monitoreo lee en vivo de a uno. */
  async getMonitoredClientIds(): Promise<string[]> {
    return (await this.loadAllSources()).filter(s => this.hasEnabledSource(s)).map(s => s.clientId);
  }

  /** Lectura en vivo de un cliente con la misma semántica que getAllClientStatuses: nunca propaga. */
  async getMonitoredClientStatus(clientId: string): Promise<ClientBackupStatusDto> {
    const sources = await this.loadClientSources(clientId);
    if (!this.hasEnabledSource(sources)) return this.disconnectedDto(sources.clientId, sources.clientName, false);
    try {
      return await this.statusFor(sources);
    } catch {
      return this.disconnectedDto(sources.clientId, sources.clientName);
    }
  }

  private snapshotToDto(s: ClientSources, snaps: VeeamDailySnapshot[]): ClientBackupStatusDto {
    const now = Date.now();
    const jobs: BackupJobStatusDto[] = snaps.map(snap => {
      const hoursAgo = snap.lastRunAt
        ? Math.round(((now - snap.lastRunAt.getTime()) / 3600000) * 10) / 10
        : snap.hoursAgo;
      return {
        provider: snap.provider ?? 'VEEAM',
        jobId: snap.jobId,
        jobName: snap.jobName,
        jobType: snap.jobType,
        isRunning: false,
        lastResult: snap.result as JobResult | null,
        lastMessage: snap.message,
        lastRunAt: snap.lastRunAt?.toISOString() ?? null,
        hoursAgo,
        isStale: hoursAgo !== null && hoursAgo > BACKUP_STALE_HOURS,
        ...(snap.details ? { items: snap.details.items, aggregate: snap.details.aggregate } : {}),
      };
    });
    return this.buildStatus(s.clientId, s.clientName, jobs, {
      lastReadAt: this.latestReadAt(snaps), hasRunningJob: false, isSnapshot: true,
    });
  }

  /** Hora de la lectura más reciente del día; filas viejas sin read_at caen a la fecha del snapshot. */
  private latestReadAt(snaps: VeeamDailySnapshot[]): string {
    const times = snaps.map(s => s.readAt?.getTime()).filter((t): t is number => t !== undefined);
    return times.length ? new Date(Math.max(...times)).toISOString() : snaps[0].snapshotDate;
  }

  async getLastSnapshot(): Promise<ClientBackupStatusDto[]> {
    const sources = await this.loadAllSources();
    if (!sources.length) return [];
    return Promise.all(
      sources.map(async s => {
        if (!this.hasEnabledSource(s)) return this.disconnectedDto(s.clientId, s.clientName);
        const latest = await this.snapshotRepo.findOne({
          where: { clientId: s.clientId },
          order: { snapshotDate: 'DESC' },
        });
        if (!latest) return this.disconnectedDto(s.clientId, s.clientName);
        const all = await this.snapshotRepo.find({
          where: { clientId: s.clientId, snapshotDate: latest.snapshotDate },
        });
        // Ignora snapshots de jobs/servidores que ya se quitaron o deshabilitaron de la config.
        const activeJetJobs = new Set(s.jetbackup.filter(j => j.isEnabled).map(j => j.jobId));
        const activePlans = new Set(s.acronis.filter(a => a.isEnabled).map(a => a.policyId));
        const snaps = all.filter(snap => {
          switch (snap.provider ?? 'VEEAM') {
            case 'JETBACKUP': return activeJetJobs.has(snap.jobId);
            case 'ACRONIS': return activePlans.has(snap.jobId);
            default: return s.veeam.some(v => v.isEnabled);
          }
        });
        if (!snaps.length) return this.disconnectedDto(s.clientId, s.clientName);
        return this.snapshotToDto(s, snaps);
      }),
    );
  }

  private disconnectedDto(clientId: string, clientName: string, monitored = true): ClientBackupStatusDto {
    return {
      clientId,
      clientName,
      status: 'disconnected',
      totalJobs: 0,
      okCount: 0,
      warnCount: 0,
      critCount: 0,
      hasRunningJob: false,
      lastReadAt: new Date().toISOString(),
      jobs: [],
      ...(monitored ? {} : { monitored: false }),
    };
  }

  async getAllClientStatuses(): Promise<ClientBackupStatusDto[]> {
    const sources = await this.loadAllSources();
    return Promise.all(
      sources.map(async s => {
        if (!this.hasEnabledSource(s)) return this.disconnectedDto(s.clientId, s.clientName, false);
        try {
          return await this.statusFor(s);
        } catch {
          return this.disconnectedDto(s.clientId, s.clientName);
        }
      }),
    );
  }

  async saveSnapshot(clientId: string, provider: BackupProvider, jobs: BackupJobStatus[]): Promise<void> {
    if (!jobs.length) return;
    const readAt = new Date();
    const date = readAt.toISOString().split('T')[0];
    const rows = jobs.map(j => ({
      clientId,
      provider,
      jobId: j.jobId,
      jobName: j.jobName,
      jobType: j.jobType,
      result: j.lastResult,
      message: j.lastMessage,
      lastRunAt: j.lastRunAt ? new Date(j.lastRunAt) : null,
      hoursAgo: j.hoursAgo,
      details: j.items !== undefined || j.aggregate !== undefined
        ? { items: j.items ?? [], aggregate: j.aggregate ?? null }
        : null,
      snapshotDate: date,
      readAt,
    }));
    await this.snapshotRepo.upsert(rows, ['clientId', 'provider', 'jobId', 'snapshotDate']);
  }

  async listConfigs(): Promise<BackupConfigResponseDto[]> {
    const [veeams, jets, acronis] = await Promise.all([
      this.configRepo.find(), this.jetbackupRepo.find(), this.acronisRepo.find(),
    ]);
    return [
      ...veeams.map(c => this.toResponseDto(c)),
      ...jets.map(c => this.toJetbackupResponseDto(c)),
      ...acronis.map(c => this.toAcronisResponseDto(c)),
    ];
  }

  async createConfig(dto: CreateVeeamConfigDto): Promise<VeeamClientConfigResponseDto> {
    const entity = this.configRepo.create({
      clientId: dto.clientId,
      clientName: dto.clientName,
      host: dto.host,
      port: dto.port,
      isEnabled: dto.isEnabled,
    });
    const saved = await this.configRepo.save(entity);
    return this.toResponseDto(saved);
  }

  async updateConfig(id: string, dto: UpdateVeeamConfigDto): Promise<VeeamClientConfigResponseDto> {
    const config = await this.configRepo.findOne({ where: { id } });
    if (!config) throw new NotFoundException();
    if (dto.clientName !== undefined) config.clientName = dto.clientName;
    if (dto.host !== undefined) config.host = dto.host;
    if (dto.port !== undefined) config.port = dto.port;
    if (dto.isEnabled !== undefined) config.isEnabled = dto.isEnabled;
    config.updatedAt = new Date();
    const saved = await this.configRepo.save(config);
    return this.toResponseDto(saved);
  }

  async deleteConfig(id: string): Promise<void> {
    await this.configRepo.delete(id);
  }

  async testConnection(id: string): Promise<TestConnectionResultDto> {
    const config = await this.configRepo.findOne({ where: { id } });
    if (!config) throw new NotFoundException();
    const { username, password } = await this.integrationConfigSvc.getVeeamConfigDecrypted();
    return this.veeamService.testConnection(config.host, config.port, username, password);
  }

  // ── JetBackup ──

  async listJetbackupJobs(): Promise<AvailableJetbackupJobDto[]> {
    const conn = await this.integrationConfigSvc.getJetbackupConfigDecrypted();
    if (!conn.url || !conn.apiKey) {
      throw new BadRequestException('JetBackup no está configurado. Completá la URL y el token en Admin → Integraciones.');
    }
    let jobs;
    try {
      jobs = await this.jetbackupService.listJobs(conn);
    } catch (err) {
      throw new BadGatewayException((err as Error).message);
    }
    const configured = new Map((await this.jetbackupRepo.find()).map(c => [c.jobId, c]));
    return jobs.map(j => ({
      jobId: j.jobId,
      name: j.name,
      disabled: j.disabled,
      configured: configured.has(j.jobId),
      configuredClientName: configured.get(j.jobId)?.clientName ?? null,
    }));
  }

  async createJetbackupConfigs(dto: CreateJetbackupConfigsDto): Promise<JetbackupJobConfigResponseDto[]> {
    const taken = await this.jetbackupRepo.find({ where: { jobId: In(dto.jobs.map(j => j.jobId)) } });
    if (taken.length) {
      throw new ConflictException(`Ya configurado: ${taken.map(t => `${t.jobName} (${t.clientName})`).join(', ')}`);
    }
    const entities = dto.jobs.map(j =>
      this.jetbackupRepo.create({
        clientId: dto.clientId,
        clientName: dto.clientName,
        jobId: j.jobId,
        jobName: j.jobName,
        isEnabled: dto.isEnabled,
      }),
    );
    const saved = await this.jetbackupRepo.save(entities);
    return saved.map(c => this.toJetbackupResponseDto(c));
  }

  async updateJetbackupConfig(id: string, dto: UpdateJetbackupConfigDto): Promise<JetbackupJobConfigResponseDto> {
    const config = await this.jetbackupRepo.findOne({ where: { id } });
    if (!config) throw new NotFoundException();
    if (dto.isEnabled !== undefined) config.isEnabled = dto.isEnabled;
    config.updatedAt = new Date();
    return this.toJetbackupResponseDto(await this.jetbackupRepo.save(config));
  }

  async deleteJetbackupConfig(id: string): Promise<void> {
    await this.jetbackupRepo.delete(id);
  }

  // ── Acronis ──

  async listAcronisPlans(): Promise<AvailableAcronisPlansDto> {
    const conn = await this.integrationConfigSvc.getAcronisConfigDecrypted();
    if (!conn.baseUrl || !conn.clientId || !conn.clientSecret) {
      throw new BadRequestException('Acronis no está configurado. Completá la URL y las credenciales en Admin → Integraciones.');
    }
    let discovery;
    try {
      discovery = await this.acronisService.listPlans(conn);
    } catch (err) {
      throw new BadGatewayException((err as Error).message);
    }
    const configured = new Map((await this.acronisRepo.find()).map(c => [c.policyId, c]));
    return {
      partial: discovery.partial,
      plans: discovery.plans.map(p => ({
        policyId: p.policyId,
        policyName: p.policyName,
        tenantName: p.tenantName,
        resourceTypes: p.resourceTypes,
        resourceCount: p.resourceCount,
        configured: configured.has(p.policyId),
        configuredClientName: configured.get(p.policyId)?.clientName ?? null,
      })),
    };
  }

  async createAcronisConfigs(dto: CreateAcronisConfigsDto): Promise<AcronisPlanConfigResponseDto[]> {
    const taken = await this.acronisRepo.find({ where: { policyId: In(dto.plans.map(p => p.policyId)) } });
    if (taken.length) {
      throw new ConflictException(`Ya configurado: ${taken.map(t => `${t.policyName} (${t.clientName})`).join(', ')}`);
    }
    const entities = dto.plans.map(p =>
      this.acronisRepo.create({
        clientId: dto.clientId,
        clientName: dto.clientName,
        policyId: p.policyId,
        policyName: p.policyName,
        tenantName: p.tenantName ?? '',
        isEnabled: dto.isEnabled,
      }),
    );
    const saved = await this.acronisRepo.save(entities);
    return saved.map(c => this.toAcronisResponseDto(c));
  }

  async updateAcronisConfig(id: string, dto: UpdateAcronisConfigDto): Promise<AcronisPlanConfigResponseDto> {
    const config = await this.acronisRepo.findOne({ where: { id } });
    if (!config) throw new NotFoundException();
    if (dto.isEnabled !== undefined) config.isEnabled = dto.isEnabled;
    config.updatedAt = new Date();
    return this.toAcronisResponseDto(await this.acronisRepo.save(config));
  }

  async deleteAcronisConfig(id: string): Promise<void> {
    await this.acronisRepo.delete(id);
  }
}
