import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { VeeamControl } from '../models/veeam-control.models';

/** Control mensual VEEAM_BACKUP: cobertura leída de Veeam cruzada con InfraDoc y VMware. */
@Injectable({ providedIn: 'root' })
export class VeeamControlService {
  constructor(private http: HttpClient) {}

  get(taskId: string): Observable<VeeamControl> {
    return this.http.get<VeeamControl>(`${environment.apiUrl}/tasks/${taskId}/veeam-control`);
  }
}
