import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { MaintenancePayload } from '../models/maintenance-log.models';
import { TaskType } from '../models/task.models';

export type LogResult = 'ok' | 'warn' | 'error';

export interface LogItem {
  item: string;
  result: LogResult;
  notes?: string;
}

export interface CreateLogPayload {
  payload: MaintenancePayload;
  notes?: string;
}

export interface MaintenanceLog {
  id: string;
  taskId: string;
  technicianId: string;
  payload: MaintenancePayload;
  notes?: string;
  registeredAt: string;
}

@Injectable({ providedIn: 'root' })
export class MaintenanceLogsService {
  constructor(private http: HttpClient) {}

  private url(taskId: string): string {
    return `${environment.apiUrl}/tasks/${taskId}/log`;
  }

  create(taskId: string, body: CreateLogPayload): Observable<MaintenanceLog> {
    return this.http.post<MaintenanceLog>(this.url(taskId), body);
  }

  update(taskId: string, body: Partial<CreateLogPayload>): Observable<MaintenanceLog> {
    return this.http.patch<MaintenanceLog>(this.url(taskId), body);
  }

  get(taskId: string): Observable<MaintenanceLog> {
    return this.http.get<MaintenanceLog>(this.url(taskId));
  }

  /** Lo que faltaba en la ficha de InfraDoc al abrir la tarea. */
  recordDocStart(taskId: string, body: { type: TaskType; docCheck: unknown }): Observable<{ docGapStart: number | null }> {
    return this.http.put<{ docGapStart: number | null }>(`${environment.apiUrl}/tasks/${taskId}/doc-start`, body);
  }
}
