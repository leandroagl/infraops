import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CreateDeviationOverridePayload,
  DeviationOverrideView,
  UpdateDeviationOverridePayload,
} from '../models/deviation-rule.models';
import { MonitoringCatalogSignal, MonitoringCatalogSource } from '../models/monitoring-signal-rules.models';
import { SignalRulePatch, SignalRulesApi } from '../../features/admin/signal-rules/signal-rules.models';

@Injectable({ providedIn: 'root' })
export class MonitoringSignalRulesService {
  private readonly base = `${environment.apiUrl}/monitoring/signal-rules`;

  constructor(private http: HttpClient) {}

  getCatalog(source: MonitoringCatalogSource): Observable<MonitoringCatalogSignal[]> {
    return this.http.get<MonitoringCatalogSignal[]>(`${this.base}/catalog/${source}`);
  }

  upsertRule(signalKey: string, payload: SignalRulePatch): Observable<MonitoringCatalogSignal> {
    return this.http.put<MonitoringCatalogSignal>(`${this.base}/${signalKey}`, payload);
  }

  createOverride(signalKey: string, payload: CreateDeviationOverridePayload): Observable<DeviationOverrideView> {
    return this.http.post<DeviationOverrideView>(`${this.base}/${signalKey}/overrides`, payload);
  }

  updateOverride(id: string, payload: UpdateDeviationOverridePayload): Observable<DeviationOverrideView> {
    return this.http.patch<DeviationOverrideView>(`${this.base}/overrides/${id}`, payload);
  }

  removeOverride(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/overrides/${id}`);
  }

  /** Adapta el servicio a la API genérica que usan la fila y el panel de excepciones. */
  asApi(): SignalRulesApi {
    return {
      upsertRule: (key, payload) => this.upsertRule(key, payload),
      createOverride: (key, payload) => this.createOverride(key, payload),
      updateOverride: (id, payload) => this.updateOverride(id, payload),
      removeOverride: id => this.removeOverride(id),
    };
  }
}
