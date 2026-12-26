import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import {
  ClientSchedule, GenerationStatus, MonthlyPreview, RotationConfig, RotationFrequency, RotationPreview, ScheduleGroup, VeeamGaps,
} from '../models/schedule.models';

@Injectable({ providedIn: 'root' })
export class SchedulesService {
  private readonly base = `${environment.apiUrl}/schedules`;

  /** Emite cada vez que se guarda un ClientSchedule, para que otras vistas (ej. generación mensual) se actualicen sin recargar. */
  private readonly scheduleUpdatedSource = new Subject<ClientSchedule>();
  readonly scheduleUpdated$ = this.scheduleUpdatedSource.asObservable();

  constructor(private http: HttpClient) {}

  findAll(): Observable<ClientSchedule[]> {
    return this.http.get<ClientSchedule[]>(this.base);
  }

  upsert(
    clientId: string,
    body: { scheduleGroup: ScheduleGroup; technicianId: string | null },
  ): Observable<ClientSchedule> {
    return this.http.put<ClientSchedule>(`${this.base}/${clientId}`, body).pipe(
      tap(updated => this.scheduleUpdatedSource.next(updated)),
    );
  }

  getMonthlyPreview(year: number, month: number): Observable<MonthlyPreview> {
    return this.http.get<MonthlyPreview>(`${this.base}/preview`, { params: { year, month } });
  }

  /** Arranca la generación en segundo plano; el avance se consulta con getGenerationStatus(). */
  startGeneration(year: number, month: number): Observable<GenerationStatus> {
    return this.http.post<GenerationStatus>(`${this.base}/generate`, { year, month });
  }

  /** Última generación desde que arrancó el backend; null si no hubo. */
  getGenerationStatus(): Observable<GenerationStatus | null> {
    return this.http.get<{ status: GenerationStatus | null }>(`${this.base}/generation`).pipe(map(r => r.status));
  }

  getVeeamGaps(month: number): Observable<VeeamGaps> {
    return this.http.get<VeeamGaps>(`${this.base}/veeam-gaps`, { params: { month } });
  }

  /** Solo desarrollo: 404 si el backend no lo habilita. */
  getDevToolsAvailable(): Observable<{ available: true }> {
    return this.http.get<{ available: true }>(`${this.base}/dev`);
  }

  /** Solo desarrollo: borra las tareas cíclicas del mes en curso y del anterior. */
  devResetCycle(): Observable<{ tasks: number }> {
    return this.http.post<{ tasks: number }>(`${this.base}/dev/reset`, {});
  }

  /** Solo desarrollo: pasa las tareas cíclicas del mes en curso al mes anterior. */
  devMoveCycleToPreviousMonth(): Observable<{ tasks: number }> {
    return this.http.post<{ tasks: number }>(`${this.base}/dev/previous-month`, {});
  }

  getRotationConfig(): Observable<RotationConfig> {
    return this.http.get<RotationConfig>(`${this.base}/rotation`);
  }

  saveRotationConfig(body: { isActive: boolean; frequency: RotationFrequency }): Observable<RotationConfig> {
    return this.http.put<RotationConfig>(`${this.base}/rotation`, body);
  }

  previewRotation(): Observable<RotationPreview> {
    return this.http.get<RotationPreview>(`${this.base}/rotation/preview`);
  }

  getTechnicians(): Observable<Array<{ id: string; user: { name: string; avatarUrl: string | null } }>> {
    return this.http.get<Array<{ id: string; user: { name: string; avatarUrl: string | null } }>>(`${environment.apiUrl}/technicians`);
  }

  getClients(): Observable<Array<{ id: string; name: string; isActive: boolean }>> {
    return this.http.get<Array<{ id: string; name: string; isActive: boolean }>>(`${environment.apiUrl}/clients`);
  }
}
