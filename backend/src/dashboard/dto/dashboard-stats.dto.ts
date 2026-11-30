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
    createdThisMonth: number;
    closedToday: number;
    closedThisMonth: number;
    unassigned: number;
    slaResolutionPct: number;
  };

  hours: {
    consumed: number;
    contracted: number;
    topClients: DashboardHoursClientDto[];
  };

  satisfaction: {
    satisfactionPct: number | null;
    total: number;
    faces: {
      happy: { count: number; pct: number };
      neutral: { count: number; pct: number };
      unhappy: { count: number; pct: number };
    };
  };

  openByStage: {
    total: number;
    stages: Array<{ name: string; count: number }>;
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
