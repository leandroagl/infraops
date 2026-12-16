import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuditFilters, AuditListResult, SuspiciousIp } from '../models/audit.models';

@Injectable({ providedIn: 'root' })
export class AuditLogsService {
  private readonly url = `${environment.apiUrl}/audit-logs`;

  constructor(private http: HttpClient) {}

  list(filters: AuditFilters, page: number, limit: number): Observable<AuditListResult> {
    const params = toParams(filters).set('page', page).set('limit', limit);
    return this.http.get<AuditListResult>(this.url, { params });
  }

  suspiciousIps(): Observable<SuspiciousIp[]> {
    return this.http.get<SuspiciousIp[]>(`${this.url}/suspicious-ips`);
  }

  exportCsv(filters: AuditFilters): Observable<Blob> {
    return this.http.get(`${this.url}/export.csv`, { params: toParams(filters), responseType: 'blob' });
  }

  purge(before: string): Observable<{ deleted: number }> {
    return this.http.delete<{ deleted: number }>(this.url, { params: { before } });
  }
}

function toParams(filters: AuditFilters): HttpParams {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
  }
  return params;
}
