import { Injectable } from '@nestjs/common';
import { OdooDashboardService } from '../integrations/odoo/odoo-dashboard.service';
import { OdooService } from '../integrations/odoo/odoo.service';
import { DashboardStatsDto } from './dto/dashboard-stats.dto';

@Injectable()
export class DashboardService {
  constructor(
    private readonly odooDashboardService: OdooDashboardService,
    private readonly odooService: OdooService,
  ) {}

  async getStats(): Promise<DashboardStatsDto> {
    const now = new Date();
    const [ticketStats, hoursRaw] = await Promise.all([
      this.odooDashboardService.getTicketStats(),
      this.odooService.getClientSubscriptionHours(now.getMonth() + 1, now.getFullYear()),
    ]);

    const withContract = hoursRaw.filter(h => h.contracted > 0);
    const consumed = withContract.reduce((sum, h) => sum + h.delivered, 0);
    const contracted = withContract.reduce((sum, h) => sum + h.contracted, 0);

    // Todos los clientes con contrato, sin recortar, ordenados de mayor a menor % de consumo
    // (los excedidos quedan arriba). El dashboard no filtra ninguno: muestra los que entren en la card.
    const topClients = [...withContract]
      .sort((a, b) => b.delivered / b.contracted - a.delivered / a.contracted)
      .map(h => ({
        clientId: h.clientId,
        name: h.clientName,
        contracted: h.contracted,
        consumed: h.delivered,
      }));

    return {
      kpi: {
        createdToday: ticketStats.createdToday,
        createdThisMonth: ticketStats.createdThisMonth,
        closedToday: ticketStats.closedToday,
        closedThisMonth: ticketStats.closedThisMonth,
        unassigned: ticketStats.openUnassigned,
        slaResolutionPct: ticketStats.slaResolution.compliancePct,
      },
      hours: { consumed, contracted, topClients },
      satisfaction: ticketStats.satisfaction,
      openByStage: ticketStats.openByStage,
      slaFirstResponse: ticketStats.slaFirstResponse,
      slaResolution: ticketStats.slaResolution,
      unassignedOverdue: ticketStats.unassignedOverdue,
      overdueByTechnician: ticketStats.overdueByTechnician,
      refreshedAt: now.toISOString(),
    };
  }
}
