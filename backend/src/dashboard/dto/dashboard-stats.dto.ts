export class DashboardHoursClientDto {
  clientId: string;
  name: string;
  contracted: number;
  consumed: number;
}

export class SlaMetricDto {
  compliancePct: number;
  onTime: number;
  closedOverdue: number;
  openOverdue: number;
}

export class DashboardStatsDto {
  kpi: {
    createdToday: number;
    closedToday: number;
    unassigned: number;
    slaResolutionPct: number;
  };

  hours: {
    consumed: number;
    contracted: number;
    topClients: DashboardHoursClientDto[];
  };

  satisfaction: {
    avg: number | null;
    total: number;
    distribution: Array<{ stars: number; count: number; pct: number }>;
    prevMonthAvg: number | null;
  };

  slaFirstResponse: SlaMetricDto;

  slaResolution: SlaMetricDto;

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
