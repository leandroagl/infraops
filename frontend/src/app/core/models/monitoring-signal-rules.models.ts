import { DeviationOverrideView, DeviationSignalValueType } from './deviation-rule.models';

export type MonitoringCatalogSource = 'backup' | 'network' | 'prtg';

/** Señal del catálogo de Monitoreo (Backups / Red). */
export interface MonitoringCatalogSignal {
  key: string;
  label: string;
  valueType: DeviationSignalValueType;
  phrase: { before: string; after: string } | null;
  enabled: boolean;
  autoTicket: boolean;
  thresholdNumber: number | null;
  ticketTitle: string | null;
  ticketDescription: string | null;
  defaultTicketTitle: string;
  defaultTicketDescription: string;
  overrides: DeviationOverrideView[];
}
