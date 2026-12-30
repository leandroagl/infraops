import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TeamSheet, TeamTechnician } from '../models/team.models';

/** Equipo: ficha mensual del técnico. */
@Injectable({ providedIn: 'root' })
export class TeamService {
  private readonly url = `${environment.apiUrl}/team/technicians`;

  constructor(private readonly http: HttpClient) {}

  /** Quienes tienen tareas en ese mes. */
  technicians(year: number, month: number): Observable<TeamTechnician[]> {
    return this.http.get<TeamTechnician[]>(this.url, { params: { year, month } });
  }

  sheet(technicianId: string, year: number, month: number): Observable<TeamSheet> {
    return this.http.get<TeamSheet>(`${this.url}/${technicianId}/sheet`, { params: { year, month } });
  }
}
