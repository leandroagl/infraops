import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AvailableDeviationSignal,
  CreateDeviationOverridePayload,
  DeviationCatalogGroup,
  DeviationCatalogSignal,
  DeviationOverrideView,
  UpdateDeviationOverridePayload,
  UpsertDeviationRulePayload,
} from '../models/deviation-rule.models';
import { TaskType } from '../models/task.models';

@Injectable({ providedIn: 'root' })
export class DeviationRulesService {
  private readonly base = `${environment.apiUrl}/deviation-rules`;

  constructor(private http: HttpClient) {}

  getAvailableSignals(): Observable<AvailableDeviationSignal[]> {
    return this.http.get<AvailableDeviationSignal[]>(`${this.base}/signals`);
  }

  getCatalog(): Observable<DeviationCatalogGroup[]> {
    return this.http.get<DeviationCatalogGroup[]>(`${this.base}/catalog`);
  }

  upsertRule(taskType: TaskType, signalKey: string, payload: UpsertDeviationRulePayload): Observable<DeviationCatalogSignal> {
    return this.http.put<DeviationCatalogSignal>(`${this.base}/${taskType}/${signalKey}`, payload);
  }

  updateTypeTags(taskType: TaskType, tagIds: number[]): Observable<{ taskType: TaskType; tagIds: number[] }> {
    return this.http.put<{ taskType: TaskType; tagIds: number[] }>(`${this.base}/types/${taskType}/tags`, { tagIds });
  }

  createOverride(taskType: TaskType, signalKey: string, payload: CreateDeviationOverridePayload): Observable<DeviationOverrideView> {
    return this.http.post<DeviationOverrideView>(`${this.base}/${taskType}/${signalKey}/overrides`, payload);
  }

  updateOverride(id: string, payload: UpdateDeviationOverridePayload): Observable<DeviationOverrideView> {
    return this.http.patch<DeviationOverrideView>(`${this.base}/overrides/${id}`, payload);
  }

  removeOverride(id: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/overrides/${id}`);
  }
}
