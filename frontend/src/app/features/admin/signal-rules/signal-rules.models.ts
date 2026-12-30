import { Observable } from 'rxjs';
import {
  CreateDeviationOverridePayload,
  DeviationOverrideView,
  DeviationSignalValueType,
  UpdateDeviationOverridePayload,
} from '../../../core/models/deviation-rule.models';

/** Campos comunes a las señales de Desvíos y de Monitoreo. */
export interface SignalRuleView {
  key: string;
  label: string;
  valueType: DeviationSignalValueType;
  phrase: { before: string; after: string } | null;
  enabled: boolean;
  thresholdNumber: number | null;
  ticketTitle: string | null;
  ticketDescription: string | null;
  defaultTicketTitle: string;
  defaultTicketDescription: string;
  overrides: DeviationOverrideView[];
  autoTicket?: boolean;
}

export interface SignalRulePatch {
  enabled?: boolean;
  autoTicket?: boolean;
  thresholdNumber?: number;
  ticketTitle?: string | null;
  ticketDescription?: string | null;
}

/** Operaciones que necesitan fila, panel de excepciones y diálogo de textos. */
export interface SignalRulesApi {
  upsertRule(key: string, payload: SignalRulePatch): Observable<SignalRuleView>;
  createOverride(key: string, payload: CreateDeviationOverridePayload): Observable<DeviationOverrideView>;
  updateOverride(id: string, payload: UpdateDeviationOverridePayload): Observable<DeviationOverrideView>;
  removeOverride(id: string): Observable<void>;
}
