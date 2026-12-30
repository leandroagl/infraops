import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuditFilters, AuditListResult, SuspiciousIp } from '../models/audit.models';
import { toQueryParams } from '../../shared/utils/query-params';

@Injectable({ providedIn: 'root' })
export class AuditLogsService {
  private readonly url = `${environment.apiUrl}/audit-logs`;

  constructor(private http: HttpClient) {}

  list(filters: AuditFilters, page: number, limit: number): Observable<AuditListResult> {
    const params = toQueryParams(filters).set('page', page).set('limit', limit);
    return this.http.get<AuditListResult>(this.url, { params });
  }

  suspiciousIps(): Observable<SuspiciousIp[]> {
    return this.http.get<SuspiciousIp[]>(`${this.url}/suspicious-ips`);
  }

  exportCsv(filters: AuditFilters): Observable<Blob> {
    return this.http.get(`${this.url}/export.csv`, { params: toQueryParams(filters), responseType: 'blob' });
  }

  purge(before: string): Observable<{ deleted: number }> {
    return this.http.delete<{ deleted: number }>(this.url, { params: { before } });
  }
}
