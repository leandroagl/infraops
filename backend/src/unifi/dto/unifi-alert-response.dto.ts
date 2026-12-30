export class AlertWithTicketDto {
  alertId: string;
  siteId: string;
  siteName: string;
  clientId: string;
  clientName: string;
  severity: 'critical' | 'high';
  type: 'console_offline' | 'device_offline' | 'wan_down' | 'wan_failover';
  message: string;
  deviceName: string;
  deviceModel: string;
  hostId: string;
  lastSeen: string;
  /** Ticket abierto vinculado (solo filas sin closedAt). */
  odooTicketId: number | null;
  /** Ticket ya cerrado en Odoo mientras la alerta sigue activa ("Ticket #X cerrado · sigue offline"). */
  closedTicketId: number | null;
  /** Dispositivo/consola: siempre (desaparece al volver). WAN: la racha llega hasta ahora. */
  ongoing: boolean;
}

/** Alerta a vincular con un ticket. */
export interface NetworkTicketAlert {
  alertId: string;
  siteId: string;
  label: string;
}
