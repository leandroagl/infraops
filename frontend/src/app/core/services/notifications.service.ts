import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  ExpirationDetail, ExpirationTypeConfigEntry, ExpirationTypeConfigRow,
} from '../models/notification.models';

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly base = `${environment.apiUrl}/notifications`;

  constructor(private http: HttpClient) {}

  getExpirationByTaskId(taskId: string): Observable<ExpirationDetail | null> {
    return this.http.get<ExpirationDetail | null>(`${this.base}/expiration-tickets/by-task/${taskId}`);
  }

  /** Config de tickets automáticos de Vencimientos: siempre todos los tipos (defaults si no hay fila). */
  getTypeConfigs(): Observable<ExpirationTypeConfigRow[]> {
    return this.http.get<ExpirationTypeConfigRow[]>(`${this.base}/config`);
  }

  patchTypeConfig(type: string, entry: ExpirationTypeConfigEntry): Observable<ExpirationTypeConfigRow> {
    return this.http.patch<ExpirationTypeConfigRow>(`${this.base}/config/${type}`, entry);
  }
}
