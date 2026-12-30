export type ExpirationType = 'asset_warranty' | 'certificate' | 'domain' | 'software' | 'service_review';

/** Detalle de un vencimiento resuelto por taskId, para el drawer de una tarea EXPIRATION_CONTROL. */
export interface ExpirationDetail {
  type: ExpirationType;
  sourceId: string;
  expireDate: string;
  clientId: string;
  clientName: string | null;
  itemName: string | null;
  make?: string;
  model?: string;
  serial?: string;
  daysUntil: number | null;
  odooTicketId: number | null;
  defaultTimeMinutes: number | null;
  slaDaysUntil: number | null;
}

export interface ExpirationTypeConfigEntry {
  enabled: boolean;
  helpdeskTeamId: number | null;
  daysAhead: number;
  tagIds: number[];
  taskName?: string | null;
  defaultTimeMinutes?: number | null;
  ticketDescription?: string | null;
  timesheetDescription?: string | null;
}

/** Fila de GET /notifications/config: la config del tipo + desde cuándo abre tickets automáticos. */
export type ExpirationTypeConfigRow = ExpirationTypeConfigEntry & {
  type: ExpirationType;
  autoTicketSince: string | null;
};
