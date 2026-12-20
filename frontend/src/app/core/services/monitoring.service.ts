import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BackupSnapshotResult, MonitoringSettings, MonitoringSettingsPatch, MonitoringSourceResult } from '../models/monitoring.models';

@Injectable({ providedIn: 'root' })
export class MonitoringService {
  private readonly base = `${environment.apiUrl}/monitoring`;
  constructor(private readonly http: HttpClient) {}

  getSource(source: 'backup' | 'network' | 'expiration'): Observable<MonitoringSourceResult> {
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

  createTicket(itemId: string): Observable<{ odooTicketId: number }> {
    return this.http.post<{ odooTicketId: number }>(`${this.base}/tickets`, { itemId });
  }

  getSettings(source: 'backup' | 'network' | 'prtg'): Observable<MonitoringSettings> {
    return this.http.get<MonitoringSettings>(`${this.base}/settings/${source}`);
  }

  patchSettings(source: 'backup' | 'network' | 'prtg', dto: MonitoringSettingsPatch): Observable<MonitoringSettings> {
    return this.http.patch<MonitoringSettings>(`${this.base}/settings/${source}`, dto);
  }
}
