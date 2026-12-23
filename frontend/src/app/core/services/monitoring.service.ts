import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AutoTicketSchedule, BackupSnapshotResult, CreateTicketResult, MonitoringSettings, MonitoringSettingsPatch, MonitoringSourcePath, MonitoringSourceResult, PrtgMuteRequest,
} from '../models/monitoring.models';
import type { MonitoringCatalogSource } from '../models/monitoring-signal-rules.models';

@Injectable({ providedIn: 'root' })
export class MonitoringService {
  private readonly base = `${environment.apiUrl}/monitoring`;
  constructor(private readonly http: HttpClient) {}

  getSource(source: MonitoringSourcePath): Observable<MonitoringSourceResult> {
    return this.http.get<MonitoringSourceResult>(`${this.base}/sources/${source}`);
  }

  /** Backups al instante desde el snapshot guardado, con la lista de clientes a leer en vivo. */
  getBackupSnapshot(): Observable<BackupSnapshotResult> {
    return this.http.get<BackupSnapshotResult>(`${this.base}/sources/backup/snapshot`);
  }

  /** Lectura en vivo de los backups de un cliente. */
  getBackupClient(clientId: string): Observable<MonitoringSourceResult> {
    return this.http.get<MonitoringSourceResult>(`${this.base}/sources/backup/clients/${clientId}`);
  }

  createTicket(itemId: string): Observable<CreateTicketResult> {
    return this.http.post<CreateTicketResult>(`${this.base}/tickets`, { itemId });
  }

  /** Silencia un sensor de PRTG (ADMIN/TL): deja de generar ítems y tickets. */
  mutePrtgSensor(dto: PrtgMuteRequest): Observable<void> {
    return this.http.post<void>(`${this.base}/prtg/mutes`, dto);
  }

  /** Horarios de los tickets automáticos con la última corrida de cada fuente. */
  getAutoTicketSchedules(): Observable<AutoTicketSchedule[]> {
    return this.http.get<AutoTicketSchedule[]>(`${this.base}/settings/schedules`);
  }

  getSettings(source: MonitoringCatalogSource): Observable<MonitoringSettings> {
    return this.http.get<MonitoringSettings>(`${this.base}/settings/${source}`);
  }

  patchSettings(source: MonitoringCatalogSource, dto: MonitoringSettingsPatch): Observable<MonitoringSettings> {
    return this.http.patch<MonitoringSettings>(`${this.base}/settings/${source}`, dto);
  }
}
