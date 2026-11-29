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

export interface FaceStat {
  count: number;
  pct: number;
}

export interface OpenByStage {
  total: number;
  stages: Array<{ name: string; count: number }>;
}

export interface DashboardStats {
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
    topClients: DashboardHoursClient[];
  };
  satisfaction: {
    satisfactionPct: number | null;
    total: number;
    faces: {
      happy: FaceStat;
      neutral: FaceStat;
      unhappy: FaceStat;
    };
  };
  openByStage: OpenByStage;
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
