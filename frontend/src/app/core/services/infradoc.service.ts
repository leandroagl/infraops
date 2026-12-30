import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ClientInfrastructure, SecurityLicense, UpsAsset } from '../models/infradoc.models';
import { AccessProbe, ServerDoc } from '../models/server-doc.models';
import { RouterDoc, RouterProbe } from '../models/router-doc.models';
import { NasDoc, NasProbe } from '../models/nas-doc.models';

@Injectable({ providedIn: 'root' })
export class InfradocService {
  constructor(private http: HttpClient) {}

  getClientInfrastructure(clientId: string): Observable<ClientInfrastructure> {
    return this.http.get<ClientInfrastructure>(
      `${environment.apiUrl}/infradoc/clients/${clientId}/infrastructure`,
    );
  }

  getSecurityLicenses(clientId: string): Observable<SecurityLicense[]> {
    return this.http.get<SecurityLicense[]>(
      `${environment.apiUrl}/infradoc/clients/${clientId}/security-licenses`,
    );
  }

  getUpsAssets(clientId: string): Observable<UpsAsset[]> {
    return this.http.get<UpsAsset[]>(
      `${environment.apiUrl}/infradoc/clients/${clientId}/ups-assets`,
    );
  }

  getServerDoc(clientId: string): Observable<ServerDoc[]> {
    return this.http.get<ServerDoc[]>(
      `${environment.apiUrl}/infradoc/clients/${clientId}/server-doc`,
    );
  }

  // Solo el id: el backend lee las URLs de InfraDoc.
  probeAccess(assetId: number): Observable<AccessProbe[]> {
    return this.http.post<AccessProbe[]>(
      `${environment.apiUrl}/infradoc/assets/${assetId}/probe-access`,
      {},
    );
  }

  getRouterDoc(clientId: string): Observable<RouterDoc> {
    return this.http.get<RouterDoc>(
      `${environment.apiUrl}/infradoc/clients/${clientId}/router-doc`,
    );
  }

  // Solo el id: el backend lee el CNAME de InfraDoc.
  probeRouterAccess(assetId: number): Observable<RouterProbe> {
    return this.http.post<RouterProbe>(
      `${environment.apiUrl}/infradoc/assets/${assetId}/probe-router-access`,
      {},
    );
  }

  getNasDoc(clientId: string): Observable<NasDoc[]> {
    return this.http.get<NasDoc[]>(
      `${environment.apiUrl}/infradoc/clients/${clientId}/nas-doc`,
    );
  }

  // Solo el id: el backend lee la URL del NAS de InfraDoc.
  probeNasAccess(assetId: number): Observable<NasProbe> {
    return this.http.post<NasProbe>(
      `${environment.apiUrl}/infradoc/assets/${assetId}/probe-nas-access`,
      {},
    );
  }
}
