import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { OdooDashboardService } from '../integrations/odoo/odoo-dashboard.service';
import { OdooService } from '../integrations/odoo/odoo.service';
import { Client } from '../clients/client.entity';
import { DashboardStatsDto } from './dto/dashboard-stats.dto';

@Injectable()
export class DashboardService {
  constructor(
    private readonly odooDashboardService: OdooDashboardService,
    private readonly odooService: OdooService,
    @InjectRepository(Client) private readonly clientRepo: Repository<Client>,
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

    const sorted = [...withContract].sort((a, b) => b.delivered - a.delivered).slice(0, 5);
    const topIds = sorted.map(h => h.clientId);
    const clients = await this.clientRepo.findBy({ id: In(topIds) });
    const clientMap = new Map(clients.map(c => [c.id, c.name]));

    const topClients = sorted.map(h => ({
      clientId: h.clientId,
      name: clientMap.get(h.clientId) ?? h.clientId,
      contracted: h.contracted,
      consumed: h.delivered,
    }));

    return {
      kpi: {
        createdToday: ticketStats.createdToday,
        closedToday: ticketStats.closedToday,
        unassigned: ticketStats.openUnassigned,
        slaResolutionPct: ticketStats.slaResolution.compliancePct,
      },
      hours: { consumed, contracted, topClients },
      satisfaction: ticketStats.satisfaction,
      slaFirstResponse: ticketStats.slaFirstResponse,
      slaResolution: ticketStats.slaResolution,
      unassignedOverdue: ticketStats.unassignedOverdue,
      overdueByTechnician: ticketStats.overdueByTechnician,
      refreshedAt: now.toISOString(),
    };
  }
}
