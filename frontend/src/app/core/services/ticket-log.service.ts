import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TicketLogFilters, TicketLogListResult, TicketLogOpener } from '../models/ticket-log.models';
import { toQueryParams } from '../../shared/utils/query-params';

/** Admin → Auditoría → Tickets Odoo. */
@Injectable({ providedIn: 'root' })
export class TicketLogService {
  private readonly url = `${environment.apiUrl}/ticket-log`;

  constructor(private http: HttpClient) {}

  list(filters: TicketLogFilters, page: number, limit: number): Observable<TicketLogListResult> {
    const params = toQueryParams(filters).set('page', page).set('limit', limit);
    return this.http.get<TicketLogListResult>(this.url, { params });
  }

  openers(): Observable<TicketLogOpener[]> {
    return this.http.get<TicketLogOpener[]>(`${this.url}/openers`);
  }

  exportCsv(filters: TicketLogFilters): Observable<Blob> {
    return this.http.get(`${this.url}/export.csv`, { params: toQueryParams(filters), responseType: 'blob' });
  }
}
