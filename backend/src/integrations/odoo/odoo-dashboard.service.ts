import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { OdooSystemRpcService } from './odoo-system-rpc.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';

export interface OdooTicketStats {
  createdToday: number;
  closedToday: number;
  openUnassigned: number;
  slaOpenOverduePct: number;
  sla: {
    compliancePct: number;
    closedOnTime: number;
    closedOverdue: number;
    openOverdue: number;
  };
  satisfaction: {
    avg: number | null;
    total: number;
    distribution: Array<{ stars: number; count: number; pct: number }>;
    prevMonthAvg: number | null;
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
}

@Injectable()
export class OdooDashboardService {
  constructor(
    private readonly systemRpc: OdooSystemRpcService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  async getTicketStats(): Promise<OdooTicketStats> {
    const cfg = await this.integrationConfigService.getOdooConfigDecrypted();
    const teamIds = this.resolveTeamIds(cfg);
    const doneStageIds = await this.resolveClosedStageIds(teamIds, cfg.stageDoneName);

    const { start, end } = this.todayRange();
    const nowStr = this.nowStr();
    const monthStart = this.firstOfMonth(0);
    const prevMonthStart = this.firstOfMonth(-1);
    const nextMonthStart = this.firstOfMonth(1);

    const [createdToday, closedToday, openUnassigned] = await Promise.all([
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['create_date', '>=', start], ['create_date', '<=', end]]], {}),
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['stage_id', 'in', doneStageIds], ['write_date', '>=', start]]], {}),
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['user_id', '=', false], ['stage_id', 'not in', doneStageIds]]], {}),
    ]);

    const [openWithSlaRaw, closedThisMonthRaw, ratingsNowRaw, ratingsPrevRaw, unassignedOverdueRaw, overdueOpenRaw] = await Promise.all([
      this.systemRpc.callKw<Array<{ id: number; sla_deadline: string | false }>>(
        'helpdesk.ticket', 'search_read',
        [[['team_id', 'in', teamIds], ['stage_id', 'not in', doneStageIds], ['sla_deadline', '!=', false]]],
        { fields: ['id', 'sla_deadline'] }),
      this.systemRpc.callKw<Array<{ id: number; sla_deadline: string | false; write_date: string }>>(
        'helpdesk.ticket', 'search_read',
        [[['team_id', 'in', teamIds], ['stage_id', 'in', doneStageIds], ['write_date', '>=', monthStart]]],
        { fields: ['id', 'sla_deadline', 'write_date'] }),
      this.systemRpc.callKw<Array<{ rating: number }>>(
        'rating.rating', 'search_read',
        [[['res_model', '=', 'helpdesk.ticket'], ['consumed', '=', true], ['create_date', '>=', monthStart], ['create_date', '<', nextMonthStart]]],
        { fields: ['rating'] }),
      this.systemRpc.callKw<Array<{ rating: number }>>(
        'rating.rating', 'search_read',
        [[['res_model', '=', 'helpdesk.ticket'], ['consumed', '=', true], ['create_date', '>=', prevMonthStart], ['create_date', '<', monthStart]]],
        { fields: ['rating'] }),
      this.systemRpc.callKw<Array<{ id: number; name: string; partner_id: [number, string] | false; sla_deadline: string }>>(
        'helpdesk.ticket', 'search_read',
        [[['team_id', 'in', teamIds], ['user_id', '=', false], ['sla_deadline', '<', nowStr], ['stage_id', 'not in', doneStageIds]]],
        { fields: ['id', 'name', 'partner_id', 'sla_deadline'], limit: 10, order: 'sla_deadline asc' }),
      this.systemRpc.callKw<Array<{ id: number; user_id: [number, string] }>>(
        'helpdesk.ticket', 'search_read',
        [[['team_id', 'in', teamIds], ['sla_deadline', '<', nowStr], ['stage_id', 'not in', doneStageIds], ['user_id', '!=', false]]],
        { fields: ['id', 'user_id'] }),
    ]);

    // SLA open overdue
    const openOverdue = openWithSlaRaw.filter(t => t.sla_deadline && t.sla_deadline < nowStr).length;
    const slaOpenOverduePct = openWithSlaRaw.length > 0
      ? Math.round((openOverdue / openWithSlaRaw.length) * 100)
      : 0;

    // SLA compliance for closed tickets this month
    let closedOnTime = 0;
    let closedOverdue = 0;
    for (const t of closedThisMonthRaw) {
      if (!t.sla_deadline) continue;
      if (t.sla_deadline >= t.write_date) {
        closedOnTime++;
      } else {
        closedOverdue++;
      }
    }
    const totalClosed = closedOnTime + closedOverdue;
    const compliancePct = totalClosed > 0 ? Math.round((closedOnTime / totalClosed) * 100) : 100;

    // Satisfaction
    const satisfaction = this.computeSatisfaction(ratingsNowRaw, ratingsPrevRaw);

    // Unassigned overdue list
    const unassignedOverdue = unassignedOverdueRaw.map(t => ({
      odooId: t.id,
      name: t.name,
      clientName: Array.isArray(t.partner_id) ? t.partner_id[1] : '',
      hoursOverdue: Math.max(0, Math.round((Date.now() - new Date(t.sla_deadline).getTime()) / 3_600_000)),
    }));

    // Overdue by technician
    const techMap = new Map<number, { name: string; count: number }>();
    for (const t of overdueOpenRaw) {
      if (!Array.isArray(t.user_id)) continue;
      const [uid, uname] = t.user_id;
      const existing = techMap.get(uid);
      if (existing) {
        existing.count++;
      } else {
        techMap.set(uid, { name: uname, count: 1 });
      }
    }
    const overdueByTechnician = Array.from(techMap.entries())
      .map(([userId, { name, count }]) => ({
        userId,
        name,
        initials: this.toInitials(name),
        count,
      }))
      .sort((a, b) => b.count - a.count);

    return {
      createdToday,
      closedToday,
      openUnassigned,
      slaOpenOverduePct,
      sla: { compliancePct, closedOnTime, closedOverdue, openOverdue },
      satisfaction,
      unassignedOverdue,
      overdueByTechnician,
    };
  }

  private resolveTeamIds(cfg: { helpdeskTeamId: number; supportHelpdeskTeamId: number | null }): number[] {
    const ids: number[] = [];
    if (cfg.helpdeskTeamId) ids.push(cfg.helpdeskTeamId);
    if (cfg.supportHelpdeskTeamId) ids.push(cfg.supportHelpdeskTeamId);
    if (ids.length === 0) {
      throw new ServiceUnavailableException('Odoo: helpdeskTeamId no configurado');
    }
    return ids;
  }

  private async resolveClosedStageIds(teamIds: number[], stageDoneName: string): Promise<number[]> {
    const stages = await this.systemRpc.callKw<Array<{ id: number }>>(
      'helpdesk.stage', 'search_read',
      [[['team_ids', 'in', teamIds], ['name', '=', stageDoneName]]],
      { fields: ['id'] },
    );
    return stages.map(s => s.id);
  }

  private todayRange(): { start: string; end: string } {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const d = String(now.getUTCDate()).padStart(2, '0');
    return { start: `${y}-${m}-${d} 00:00:00`, end: `${y}-${m}-${d} 23:59:59` };
  }

  private nowStr(): string {
    return new Date().toISOString().replace('T', ' ').substring(0, 19);
  }

  private firstOfMonth(offsetMonths: number): string {
    const now = new Date();
    const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offsetMonths, 1));
    const y = target.getUTCFullYear();
    const m = String(target.getUTCMonth() + 1).padStart(2, '0');
    return `${y}-${m}-01 00:00:00`;
  }

  private computeSatisfaction(
    nowRatings: Array<{ rating: number }>,
    prevRatings: Array<{ rating: number }>,
  ): OdooTicketStats['satisfaction'] {
    const total = nowRatings.length;
    const avg = total > 0
      ? parseFloat((nowRatings.reduce((s, r) => s + r.rating, 0) / total).toFixed(1))
      : null;

    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of nowRatings) {
      const star = Math.min(5, Math.max(1, Math.round(r.rating)));
      counts[star] = (counts[star] ?? 0) + 1;
    }
    const distribution = [5, 4, 3, 2, 1].map(stars => ({
      stars,
      count: counts[stars] ?? 0,
      pct: total > 0 ? Math.round(((counts[stars] ?? 0) / total) * 100) : 0,
    }));

    const prevTotal = prevRatings.length;
    const prevMonthAvg = prevTotal > 0
      ? parseFloat((prevRatings.reduce((s, r) => s + r.rating, 0) / prevTotal).toFixed(1))
      : null;

    return { avg, total, distribution, prevMonthAvg };
  }

  private toInitials(name: string): string {
    return name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(w => w[0].toUpperCase())
      .join('');
  }
}
