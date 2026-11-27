export interface DashboardHoursClient {
  clientId: string;
  name: string;
  contracted: number;
  consumed: number;
}

export interface SlaMetric {
  compliancePct: number;
  onTime: number;
  closedOverdue: number;
  openOverdue: number;
}

export interface DashboardStats {
  kpi: {
    createdToday: number;
    closedToday: number;
    unassigned: number;
    slaResolutionPct: number;
  };
  hours: {
    consumed: number;
    contracted: number;
    topClients: DashboardHoursClient[];
  };
  satisfaction: {
    avg: number | null;
    total: number;
    distribution: Array<{ stars: number; count: number; pct: number }>;
    prevMonthAvg: number | null;
  };
  slaFirstResponse: SlaMetric;
  slaResolution: SlaMetric;
  unassignedOverdue: Array<{
    odooId: number;
    name: string;
    clientName: string;
    hoursOverdue: number;
  }>;
  overdueByTechnician: Array<{
    userId: number;
    name: string;
    initials: string;
    count: number;
    firstResponseTickets: number[];
    resolutionTickets: number[];
  }>;
  refreshedAt: string;
}
