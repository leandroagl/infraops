export interface AppNotificationPayload {
  clientName?: string;
  expirationType?: string;
  itemName?: string;
  daysUntil?: number;
  odooTicketId?: number;
  /** PRTG_UNREACHABLE: ISO desde cuándo no responde. */
  since?: string;
}

export interface AppNotification {
  id: string;
  type: string;
  payload: AppNotificationPayload;
  createdAt: string;
}
