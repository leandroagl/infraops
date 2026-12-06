import { TaskType } from './task.models';

export type DeviationOperator = 'gt' | 'gte' | 'lt' | 'lte' | 'eq';
export type DeviationSignalValueType = 'number' | 'boolean';

export interface AvailableDeviationSignal {
  taskType: TaskType;
  key: string;
  label: string;
  valueType: DeviationSignalValueType;
}

export interface DeviationOverrideView {
  id: string;
  clientId: string;
  clientName: string;
  enabled: boolean;
  thresholdNumber: number | null;
}

export interface DeviationCatalogSignal {
  key: string;
  label: string;
  valueType: DeviationSignalValueType;
  operator: DeviationOperator | null;
  phrase: { before: string; after: string } | null;
  enabled: boolean;
  thresholdNumber: number | null;
  ticketTitle: string | null;
  ticketDescription: string | null;
  defaultTicketTitle: string;
  defaultTicketDescription: string;
  overrides: DeviationOverrideView[];
}

export interface DeviationCatalogGroup {
  taskType: TaskType;
  tagIds: number[];
  signals: DeviationCatalogSignal[];
}

export interface UpsertDeviationRulePayload {
  enabled?: boolean;
  thresholdNumber?: number;
  ticketTitle?: string | null;
  ticketDescription?: string | null;
}

export interface CreateDeviationOverridePayload {
  clientId: string;
  enabled: boolean;
  thresholdNumber?: number;
}

export interface UpdateDeviationOverridePayload {
  enabled?: boolean;
  thresholdNumber?: number | null;
}
