// backend/src/integrations/veeam/veeam.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import * as https from 'https';
import type { VeeamJob, VeeamJobDetail, VeeamSession, VeeamApiResponse, BackupJobStatus } from './dto/veeam-api.dto';
import { buildCoverage, RawObjectPoints, VeeamCoverage, VeeamBackupRef } from './veeam-coverage';
import { BACKUP_STALE_HOURS } from '../../backups/backup-provider';

@Injectable()
export class VeeamService {
  private readonly logger = new Logger(VeeamService.name);
  // De la más nueva a la más vieja: el servidor rechaza con 400 las que no soporta.
  // 1.2-rev0 primero: es la única que trae `type` (Full/Increment) en los restore points.
  private readonly VERSION_CANDIDATES = ['1.2-rev0', '1.1-rev2', '1.1-rev1', '1.1-rev0', '1.0-rev1', '1.0-rev0'];
  // VBR 12.1+ genera sesiones MalwareDetection/ConfigurationBackup que llenan la primera página:
  // se pagina hasta encontrar la última sesión de cada job, con tope para no recorrer todo el historial.
  private readonly SESSIONS_PAGE = 500;
  private readonly MAX_SESSION_PAGES = 10;
  private readonly httpsAgent = new https.Agent({ rejectUnauthorized: false });
  // Puntos de restauración: se pagina de más nuevo a más viejo hasta salir del mes evaluado.
  private RESTORE_POINTS_PAGE = 100;
  private readonly LIST_LIMIT = 500;
  private readonly RESTORE_POINTS_CONCURRENCY = 5;
  // cache host:port → versión que funcionó, para no renegociar en cada llamada
  private readonly versionCache = new Map<string, string>();

  constructor(private readonly httpService: HttpService) {}

  private baseUrl(host: string, port: number): string {
    return `https://${host}:${port}`;
  }

  private apiHeaders(token: string, version: string) {
    return {
      Authorization: `Bearer ${token}`,
      'x-api-version': version,
      Accept: 'application/json',
    };
  }

  private isVersionError(err: unknown): boolean {
    const axiosErr = err as { response?: { status?: number } };
    return axiosErr?.response?.status === 400;
  }

  private async tryAuthenticate(
    host: string, port: number, username: string, password: string, version: string,
  ): Promise<string> {
    const url = `${this.baseUrl(host, port)}/api/oauth2/token`;
    const body = `grant_type=password&username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
    const res = await firstValueFrom(
      this.httpService.post<{ access_token?: string }>(url, body, {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'x-api-version': version,
        },
        httpsAgent: this.httpsAgent,
        timeout: 15000,
      }),
    );
    if (!res.data.access_token) throw new Error('Authentication failed');
    return res.data.access_token;
  }

  private async authenticate(
    host: string, port: number, username: string, password: string,
  ): Promise<{ token: string; version: string }> {
    const cacheKey = `${host}:${port}`;
    const cached = this.versionCache.get(cacheKey);
    const candidates = cached
      ? [cached, ...this.VERSION_CANDIDATES.filter(v => v !== cached)]
      : this.VERSION_CANDIDATES;

    for (const version of candidates) {
      try {
        const token = await this.tryAuthenticate(host, port, username, password, version);
        this.versionCache.set(cacheKey, version);
        return { token, version };
      } catch (err) {
        if (this.isVersionError(err)) continue;
        throw err;
      }
    }
    throw new Error('No se encontró versión de API compatible con este servidor Veeam');
  }

  private async getJobs(baseUrl: string, token: string, version: string): Promise<VeeamJob[]> {
    const res = await firstValueFrom(
      this.httpService.get<VeeamApiResponse<VeeamJob>>(`${baseUrl}/api/v1/jobs`, {
        headers: this.apiHeaders(token, version),
        httpsAgent: this.httpsAgent,
        timeout: 30000,
      }),
    );
    return res.data.data ?? [];
  }

  // Sin filtrar por sessionType: la API 1.0 (VBR 11) lo devuelve como "Job" y la 1.1 como "BackupJob".
  // Se cruza contra la lista de jobs por jobId, o por nombre si la sesión no lo trae (ver getJobStatuses).
  private async getSessionsPage(
    baseUrl: string, token: string, version: string, skip: number,
  ): Promise<VeeamSession[]> {
    const res = await firstValueFrom(
      this.httpService.get<VeeamApiResponse<VeeamSession>>(`${baseUrl}/api/v1/sessions`, {
        headers: this.apiHeaders(token, version),
        params: { skip, limit: this.SESSIONS_PAGE, orderColumn: 'CreationTime', orderAsc: false },
        httpsAgent: this.httpsAgent,
        timeout: 30000,
      }),
    );
    return res.data.data ?? [];
  }

  private hoursAgo(isoStr: string | null): number | null {
    if (!isoStr) return null;
    return (Date.now() - new Date(isoStr).getTime()) / 3600000;
  }

  private buildJobStatus(job: VeeamJob, lastSession: VeeamSession | null): BackupJobStatus {
    if (!lastSession) {
      return {
        jobId: job.id, jobName: job.name, jobType: job.type,
        isRunning: false, lastResult: null, lastMessage: null,
        lastRunAt: null, hoursAgo: null, isStale: true, // job huérfano: revisar o depurar
      };
    }
    const isRunning = lastSession.state === 'Working' || lastSession.state === 'Starting';
    const refTime = lastSession.endTime ?? lastSession.creationTime;
    const hours = this.hoursAgo(refTime);
    return {
      jobId: job.id,
      jobName: job.name,
      jobType: job.type,
      isRunning,
      lastResult: lastSession.result?.result ?? null,
      lastMessage: lastSession.result?.message ?? null,
      lastRunAt: refTime,
      hoursAgo: hours !== null ? Math.round(hours * 10) / 10 : null,
      isStale: hours !== null && !isRunning && hours > BACKUP_STALE_HOURS,
    };
  }

  async getJobStatuses(
    host: string, port: number, username: string, password: string,
  ): Promise<BackupJobStatus[]> {
    const base = this.baseUrl(host, port);
    const { token, version } = await this.authenticate(host, port, username, password);
    const [jobs, firstPage] = await Promise.all([
      this.getJobs(base, token, version),
      this.getSessionsPage(base, token, version, 0),
    ]);
    const jobIds = new Set(jobs.map(j => j.id));
    const jobIdByName = new Map(jobs.map(j => [j.name, j.id]));
    const lastByJob = new Map<string, VeeamSession>();
    const sessions: VeeamSession[] = [];
    let page = firstPage;
    for (let n = 1; ; n++) {
      sessions.push(...page);
      for (const s of page) {
        // Las sesiones vienen de la más nueva a la más vieja: la primera de cada job es la última.
        const jobId = s.jobId ?? jobIdByName.get(s.name);
        if (jobId && jobIds.has(jobId) && !lastByJob.has(jobId)) lastByJob.set(jobId, s);
      }
      const done = lastByJob.size === jobIds.size || page.length < this.SESSIONS_PAGE;
      if (done || n >= this.MAX_SESSION_PAGES) break;
      page = await this.getSessionsPage(base, token, version, n * this.SESSIONS_PAGE);
    }
    const withoutSession = jobs.filter(j => !lastByJob.has(j.id));
    if (withoutSession.length) {
      const types = [...new Set(sessions.map(s => s.sessionType))].join(', ') || 'ninguno';
      this.logger.warn(
        `Veeam ${host}:${port} (API ${version}): ${withoutSession.length}/${jobs.length} jobs sin sesión ` +
        `[${withoutSession.map(j => j.name).join(', ')}]; sesiones leídas=${sessions.length}, sessionType vistos=[${types}]`,
      );
    }
    return jobs.map(j => this.buildJobStatus(j, lastByJob.get(j.id) ?? null));
  }

  private async getList<T>(baseUrl: string, token: string, version: string, path: string, params: Record<string, unknown> = {}): Promise<T[]> {
    const res = await firstValueFrom(
      this.httpService.get<VeeamApiResponse<T>>(`${baseUrl}${path}`, {
        headers: this.apiHeaders(token, version),
        params: { limit: this.LIST_LIMIT, ...params },
        httpsAgent: this.httpsAgent,
        timeout: 30000,
      }),
    );
    return res.data.data ?? [];
  }

  private async getServerVersion(baseUrl: string, token: string, version: string): Promise<string | null> {
    try {
      const res = await firstValueFrom(
        this.httpService.get<{ buildVersion?: string }>(`${baseUrl}/api/v1/serverInfo`, {
          headers: this.apiHeaders(token, version), httpsAgent: this.httpsAgent, timeout: 15000,
        }),
      );
      return res.data?.buildVersion ?? null;
    } catch {
      return null;
    }
  }

  private async getObjectPoints(
    baseUrl: string, token: string, version: string, objectId: string, monthStart: Date,
  ): Promise<RawObjectPoints['points']> {
    const points: RawObjectPoints['points'] = [];
    for (let skip = 0; ; skip += this.RESTORE_POINTS_PAGE) {
      const page = await this.getList<RawObjectPoints['points'][number]>(
        baseUrl, token, version, `/api/v1/backupObjects/${objectId}/restorePoints`,
        { skip, limit: this.RESTORE_POINTS_PAGE, orderColumn: 'CreationTime', orderAsc: false },
      );
      points.push(...page);
      const oldest = page[page.length - 1];
      if (page.length < this.RESTORE_POINTS_PAGE || !oldest || new Date(oldest.creationTime) < monthStart) break;
    }
    return points;
  }

  /** Fulls del mes y último punto por VM, agrupados por job (control mensual VEEAM_BACKUP). */
  async getCoverage(
    host: string, port: number, username: string, password: string, monthStart: Date,
  ): Promise<VeeamCoverage> {
    const base = this.baseUrl(host, port);
    const { token, version } = await this.authenticate(host, port, username, password);
    const [serverVersion, jobs, backups, objects] = await Promise.all([
      this.getServerVersion(base, token, version),
      this.getList<VeeamJobDetail>(base, token, version, '/api/v1/jobs'),
      this.getList<VeeamBackupRef>(base, token, version, '/api/v1/backups'),
      this.getList<{ id: string; name: string }>(base, token, version, '/api/v1/backupObjects'),
    ]);
    const withPoints: RawObjectPoints[] = [];
    for (let i = 0; i < objects.length; i += this.RESTORE_POINTS_CONCURRENCY) {
      const chunk = objects.slice(i, i + this.RESTORE_POINTS_CONCURRENCY);
      withPoints.push(...await Promise.all(chunk.map(async (o) => ({
        objectName: o.name,
        points: await this.getObjectPoints(base, token, version, o.id, monthStart),
      }))));
    }
    return { version: serverVersion, jobs: buildCoverage(jobs, backups, withPoints, monthStart) };
  }

  async testConnection(
    host: string, port: number, username: string, password: string,
  ): Promise<{ success: boolean; message: string; jobCount?: number }> {
    try {
      const base = this.baseUrl(host, port);
      const { token, version } = await this.authenticate(host, port, username, password);
      const jobs = await this.getJobs(base, token, version);
      return { success: true, message: `Conectado. ${jobs.length} jobs encontrados.`, jobCount: jobs.length };
    } catch (err) {
      return { success: false, message: (err as Error).message };
    }
  }
}
