import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import type {
  AvailablePrtgProbe, CreatePrtgProbeRequest, PrtgMute, PrtgProbeMapping, UpdatePrtgProbeRequest,
} from '../models/prtg.models';

@Injectable({ providedIn: 'root' })
export class PrtgService {
  private readonly base = `${environment.apiUrl}/prtg`;

  constructor(private readonly http: HttpClient) {}

  getProbes(): Observable<PrtgProbeMapping[]>              { return this.http.get<PrtgProbeMapping[]>(`${this.base}/probes`); }
  getAvailableProbes(): Observable<AvailablePrtgProbe[]>   { return this.http.get<AvailablePrtgProbe[]>(`${this.base}/probes/available`); }
  createProbe(dto: CreatePrtgProbeRequest): Observable<PrtgProbeMapping>            { return this.http.post<PrtgProbeMapping>(`${this.base}/probes`, dto); }
  updateProbe(id: string, dto: UpdatePrtgProbeRequest): Observable<PrtgProbeMapping> { return this.http.patch<PrtgProbeMapping>(`${this.base}/probes/${id}`, dto); }
  deleteProbe(id: string): Observable<void>                { return this.http.delete<void>(`${this.base}/probes/${id}`); }
  getMutes(): Observable<PrtgMute[]>                       { return this.http.get<PrtgMute[]>(`${this.base}/mutes`); }
  deleteMute(sensorObjid: number): Observable<void>        { return this.http.delete<void>(`${this.base}/mutes/${sensorObjid}`); }
}
