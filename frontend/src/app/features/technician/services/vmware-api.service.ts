import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { VmwareHealthResult } from '../../../core/models/maintenance-log.models';

@Injectable({ providedIn: 'root' })
export class VmwareApiService {
  constructor(private readonly http: HttpClient) {}

  /** Solo el id del asset: el backend lee la URL del ESXi de InfraDoc. */
  healthCheck(assetId: number): Observable<VmwareHealthResult> {
    return this.http.post<VmwareHealthResult>(
      `${environment.apiUrl}/integrations/vmware/assets/${assetId}/health-check`,
      {},
    );
  }
}
