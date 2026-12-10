import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import {
  ClientSchedule, GenerationResult, MonthlyPreview, RotationConfig, RotationFrequency, RotationPreview, ScheduleGroup,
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

  generateMonth(year: number, month: number): Observable<GenerationResult> {
    return this.http.post<GenerationResult>(`${this.base}/generate`, { year, month });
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
