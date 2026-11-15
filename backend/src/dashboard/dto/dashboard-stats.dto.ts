export class DashboardHoursClientDto {
  clientId: string;
  name: string;
  contracted: number;
  consumed: number;
}

export class DashboardStatsDto {
  kpi: {
    createdToday: number;
    closedToday: number;
    unassigned: number;
    slaOpenOverduePct: number;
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

  sla: {
    compliancePct: number;
    closedOnTime: number;
    closedOverdue: number;
    openOverdue: number;
  };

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
  }>;

  refreshedAt: string;
}
