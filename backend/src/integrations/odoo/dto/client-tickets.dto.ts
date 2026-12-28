export interface ClientTicketDto {
  id: number;
  name: string;
  assignee: string | null;
  stage: string;
  /** null = Soporte; nombre del equipo para el resto (ej. Laboratorio). */
  team: string | null;
  createdAt: string;
  closedAt: string | null;
  /** Solo en tickets abiertos. */
  slaOverdue: boolean;
  hoursSpent: number;
}

export interface ClientTicketsDto {
  /** false = el cliente no tiene partner de Odoo asociado (distinto de "sin tickets"). */
  linked: boolean;
  open: ClientTicketDto[];
  /** Últimos 30 días, hasta 100. */
  closed: ClientTicketDto[];
  closedTotal: number;
}
