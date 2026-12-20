import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface SlaDigestConfigDto {
  enabled: boolean;
  /** HH:MM hora local, en punto o y media. */
  sendTime: string;
  /** ISO: 1=lunes … 7=domingo. */
  weekdays: number[];
  teamIds: number[];
  /** YYYY-MM-DD del último envío programado. */
  lastSentOn: string | null;
  /** Solo true con el backend en desarrollo. */
  sendNowAvailable: boolean;
}

export type SlaDigestConfigPatch = Partial<Pick<SlaDigestConfigDto, 'enabled' | 'sendTime' | 'weekdays' | 'teamIds'>>;

export interface SlaDigestSendResult {
  sent: number;
  failed: number;
  mailed: number;
}

/** Admin → Automatización → Resumen SLA. */
@Injectable({ providedIn: 'root' })
export class SlaDigestService {
  private readonly url = `${environment.apiUrl}/sla-digest`;

  constructor(private http: HttpClient) {}

  getConfig(): Observable<SlaDigestConfigDto> {
    return this.http.get<SlaDigestConfigDto>(`${this.url}/config`);
  }

  updateConfig(patch: SlaDigestConfigPatch): Observable<SlaDigestConfigDto> {
    return this.http.patch<SlaDigestConfigDto>(`${this.url}/config`, patch);
  }

  sendNow(): Observable<SlaDigestSendResult> {
    return this.http.post<SlaDigestSendResult>(`${this.url}/send-now`, {});
  }
}
