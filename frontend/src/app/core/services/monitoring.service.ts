import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { MonitoringSourceResult } from '../models/monitoring.models';

@Injectable({ providedIn: 'root' })
export class MonitoringService {
  private readonly base = `${environment.apiUrl}/monitoring`;
  constructor(private readonly http: HttpClient) {}

  getSource(source: 'backup' | 'network' | 'expiration'): Observable<MonitoringSourceResult> {
    return this.http.get<MonitoringSourceResult>(`${this.base}/sources/${source}`);
  }

  createTicket(itemId: string): Observable<{ odooTicketId: number }> {
    return this.http.post<{ odooTicketId: number }>(`${this.base}/tickets`, { itemId });
  }
}
