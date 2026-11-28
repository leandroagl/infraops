import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { OdooSystemRpcService } from './odoo-system-rpc.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';

export interface SlaMetricStats {
  compliancePct: number;
  onTime: number;
  closedOverdue: number;
  openOverdue: number;
}

export interface OdooTicketStats {
  createdToday: number;
  closedToday: number;
  openUnassigned: number;
  slaFirstResponse: SlaMetricStats;
  slaResolution: SlaMetricStats;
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
    firstResponseTickets: number[];
    resolutionTickets: number[];
  }>;
}

@Injectable()
export class OdooDashboardService {
  private readonly logger = new Logger(OdooDashboardService.name);

  constructor(
    private readonly systemRpc: OdooSystemRpcService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  async getTicketStats(): Promise<OdooTicketStats> {
    const cfg = await this.integrationConfigService.getOdooConfigDecrypted();
    const teamIds = this.resolveTeamIds(cfg);

    // resolveClosedStageIds runs first to ensure auth is cached before parallel calls
    const doneStageIds = await this.resolveClosedStageIds(teamIds, cfg.stageDoneName);
    const [foldedStageIds, slaPolicies, stageSequences] = await Promise.all([
      this.resolveFoldedStageIdsSafe(teamIds),
      this.resolveSlaPoliciesSafe(teamIds),
      this.resolveStageSequencesSafe(teamIds),
    ]);

    // Classify SLA by stage sequence: lowest-sequence stage in policies = first response, rest = resolution
    const { firstResponseSlaIds, resolutionSlaIds } = this.classifySlaIds(slaPolicies, stageSequences);

    // Folded stages are excluded everywhere, done stages only from open-ticket queries
    const excludedFromOpen = [...new Set([...doneStageIds, ...foldedStageIds])];

    const { start, end } = this.todayRange();
    const nowStr = this.nowStr();
    const monthStart = this.firstOfMonth(0);
    const prevMonthStart = this.firstOfMonth(-1);
    const nextMonthStart = this.firstOfMonth(1);

    const [createdToday, closedToday, openUnassigned] = await Promise.all([
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['create_date', '>=', start], ['create_date', '<=', end]]], {}),
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['stage_id', 'in', doneStageIds], ['close_date', '>=', start], ['close_date', '<=', end]]], {}),
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['user_id', '=', false], ['stage_id', 'not in', excludedFromOpen]]], {}),
    ]);

    const [
      ratingsNowRaw, ratingsPrevRaw,
      unassignedOverdueRaw, overdueOpenRaw,
      firstResponseSlaStatusRaw, resolutionSlaStatusRaw,
    ] = await Promise.all([
      this.systemRpc.callKw<Array<{ rating: number }>>(
        'rating.rating', 'search_read',
        [[['res_model', '=', 'helpdesk.ticket'], ['consumed', '=', true], ['rating', '>', 0], ['create_date', '>=', monthStart], ['create_date', '<', nextMonthStart]]],
        { fields: ['rating'] }),
      this.systemRpc.callKw<Array<{ rating: number }>>(
        'rating.rating', 'search_read',
        [[['res_model', '=', 'helpdesk.ticket'], ['consumed', '=', true], ['rating', '>', 0], ['create_date', '>=', prevMonthStart], ['create_date', '<', monthStart]]],
        { fields: ['rating'] }),
      this.systemRpc.callKw<Array<{ id: number; name: string; partner_id: [number, string] | false; sla_deadline: string }>>(
        'helpdesk.ticket', 'search_read',
        [[['team_id', 'in', teamIds], ['user_id', '=', false], ['sla_deadline', '<', nowStr], ['stage_id', 'not in', excludedFromOpen]]],
        { fields: ['id', 'name', 'partner_id', 'sla_deadline'], limit: 10, order: 'sla_deadline asc' }),
      this.systemRpc.callKw<Array<{ id: number; user_id: [number, string] }>>(
        'helpdesk.ticket', 'search_read',
        [[['team_id', 'in', teamIds], ['sla_deadline', '<', nowStr], ['stage_id', 'not in', excludedFromOpen], ['user_id', '!=', false]]],
        { fields: ['id', 'user_id'] }),
      firstResponseSlaIds.length > 0
        ? this.systemRpc.callKw<Array<{ deadline: string | false; reached_datetime: string | false }>>(
            'helpdesk.sla.status', 'search_read',
            [[['sla_id', 'in', firstResponseSlaIds], ['ticket_id.create_date', '>=', monthStart], ['ticket_id.active', '=', true]]],
            { fields: ['deadline', 'reached_datetime'] })
        : Promise.resolve([]),
      resolutionSlaIds.length > 0
        ? this.systemRpc.callKw<Array<{ deadline: string | false; reached_datetime: string | false }>>(
            'helpdesk.sla.status', 'search_read',
            [[['sla_id', 'in', resolutionSlaIds], ['ticket_id.create_date', '>=', monthStart], ['ticket_id.active', '=', true]]],
            { fields: ['deadline', 'reached_datetime'] })
        : Promise.resolve([]),
    ]);

    const satisfaction = this.computeSatisfaction(ratingsNowRaw, ratingsPrevRaw);

    const unassignedOverdue = unassignedOverdueRaw.map(t => ({
      odooId: t.id,
      name: t.name,
      clientName: Array.isArray(t.partner_id) ? t.partner_id[1] : '',
      hoursOverdue: Math.max(0, Math.round((Date.now() - new Date(t.sla_deadline.replace(' ', 'T') + 'Z').getTime()) / 3_600_000)),
    }));

    const overdueByTechnician = await this.buildOverdueByTechnician(
      overdueOpenRaw, firstResponseSlaIds, resolutionSlaIds, nowStr,
    );

    return {
      createdToday,
      closedToday,
      openUnassigned,
      slaFirstResponse: this.computeSlaMetric(firstResponseSlaStatusRaw, nowStr),
      slaResolution: this.computeSlaMetric(resolutionSlaStatusRaw, nowStr),
      satisfaction,
      unassignedOverdue,
      overdueByTechnician,
    };
  }

  private async buildOverdueByTechnician(
    tickets: Array<{ id: number; user_id: [number, string] }>,
    firstResponseSlaIds: number[],
    resolutionSlaIds: number[],
    nowStr: string,
  ): Promise<OdooTicketStats['overdueByTechnician']> {
    const assigned = tickets.filter(t => Array.isArray(t.user_id));
    if (assigned.length === 0) return [];

    const allSlaIds = [...firstResponseSlaIds, ...resolutionSlaIds];
    const statuses = allSlaIds.length > 0
      ? await this.systemRpc.callKw<Array<{ ticket_id: [number, string]; sla_id: [number, string] }>>(
          'helpdesk.sla.status', 'search_read',
          [[
            ['ticket_id', 'in', assigned.map(t => t.id)],
            ['sla_id', 'in', allSlaIds],
            ['reached_datetime', '=', false],
            ['deadline', '<', nowStr],
          ]],
          { fields: ['ticket_id', 'sla_id'] })
      : [];

    const firstResponse = new Set<number>();
    const resolution = new Set<number>();
    for (const st of statuses) {
      if (!Array.isArray(st.ticket_id) || !Array.isArray(st.sla_id)) continue;
      const [ticketId] = st.ticket_id;
      const [slaId] = st.sla_id;
      if (firstResponseSlaIds.includes(slaId)) firstResponse.add(ticketId);
      else if (resolutionSlaIds.includes(slaId)) resolution.add(ticketId);
    }

    const techMap = new Map<number, {
      name: string; tickets: Set<number>; firstResponseTickets: number[]; resolutionTickets: number[];
    }>();
    for (const t of assigned) {
      const inFr = firstResponse.has(t.id);
      const inRes = resolution.has(t.id);
      if (!inFr && !inRes) continue;
      const [uid, uname] = t.user_id;
      let entry = techMap.get(uid);
      if (!entry) {
        entry = { name: uname, tickets: new Set(), firstResponseTickets: [], resolutionTickets: [] };
        techMap.set(uid, entry);
      }
      entry.tickets.add(t.id);
      if (inFr) entry.firstResponseTickets.push(t.id);
      if (inRes) entry.resolutionTickets.push(t.id);
    }

    return Array.from(techMap.entries())
      .map(([userId, e]) => ({
        userId,
        name: e.name,
        initials: this.toInitials(e.name),
        count: e.tickets.size,
        firstResponseTickets: e.firstResponseTickets.sort((a, b) => a - b),
        resolutionTickets: e.resolutionTickets.sort((a, b) => a - b),
      }))
      .sort((a, b) => b.count - a.count);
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

  private async resolveStageSequences(teamIds: number[]): Promise<Map<number, number>> {
    const stages = await this.systemRpc.callKw<Array<{ id: number; sequence: number }>>(
      'helpdesk.stage', 'search_read',
      [[['team_ids', 'in', teamIds]]],
      { fields: ['id', 'sequence'] },
    );
    return new Map(stages.map(s => [s.id, s.sequence]));
  }

  private async resolveStageSequencesSafe(teamIds: number[]): Promise<Map<number, number>> {
    try {
      return await this.resolveStageSequences(teamIds);
    } catch (err) {
      this.logger.warn(`No se pudieron obtener secuencias de stages: ${(err as Error).message}`);
      return new Map();
    }
  }

  private classifySlaIds(
    policies: Array<{ id: number; stageId: number }>,
    stageSequences: Map<number, number>,
  ): { firstResponseSlaIds: number[]; resolutionSlaIds: number[] } {
    if (policies.length === 0 || stageSequences.size === 0) {
      if (policies.length > 0) {
        this.logger.warn('classifySlaIds: stageSequences vacío, no se pueden clasificar las políticas SLA');
      }
      return { firstResponseSlaIds: [], resolutionSlaIds: [] };
    }

    const knownSeqs = policies.map(p => stageSequences.get(p.stageId)).filter((s): s is number => s !== undefined);
    if (knownSeqs.length === 0) {
      this.logger.warn('classifySlaIds: ningún stage de las políticas SLA tiene sequence conocida');
      return { firstResponseSlaIds: [], resolutionSlaIds: [] };
    }

    const minSeq = Math.min(...knownSeqs);
    const firstResponseSlaIds: number[] = [];
    const resolutionSlaIds: number[] = [];
    for (const p of policies) {
      const seq = stageSequences.get(p.stageId);
      if (seq === minSeq) {
        firstResponseSlaIds.push(p.id);
      } else if (seq !== undefined) {
        resolutionSlaIds.push(p.id);
      }
    }
    return { firstResponseSlaIds, resolutionSlaIds };
  }

  private async resolveFoldedStageIds(teamIds: number[]): Promise<number[]> {
    const stages = await this.systemRpc.callKw<Array<{ id: number }>>(
      'helpdesk.stage', 'search_read',
      [[['team_ids', 'in', teamIds], ['fold', '=', true]]],
      { fields: ['id'] },
    );
    return stages.map(s => s.id);
  }

  private async resolveFoldedStageIdsSafe(teamIds: number[]): Promise<number[]> {
    try {
      return await this.resolveFoldedStageIds(teamIds);
    } catch (err) {
      this.logger.warn(`No se pudieron obtener stages plegados, se omiten: ${(err as Error).message}`);
      return [];
    }
  }

  private async resolveSlaPolicies(teamIds: number[]): Promise<Array<{ id: number; stageId: number; stageName: string }>> {
    const policies = await this.systemRpc.callKw<Array<{ id: number; stage_id: [number, string] | false }>>(
      'helpdesk.sla', 'search_read',
      [[['team_id', 'in', teamIds]]],
      { fields: ['id', 'stage_id'] },
    );
    return policies
      .filter(p => Array.isArray(p.stage_id))
      .map(p => ({
        id: p.id,
        stageId: (p.stage_id as [number, string])[0],
        stageName: (p.stage_id as [number, string])[1],
      }));
  }

  private async resolveSlaPoliciesSafe(teamIds: number[]): Promise<Array<{ id: number; stageId: number; stageName: string }>> {
    try {
      return await this.resolveSlaPolicies(teamIds);
    } catch (err) {
      this.logger.warn(`No se pudieron obtener políticas SLA, se omiten: ${(err as Error).message}`);
      return [];
    }
  }

  private computeSlaMetric(
    records: Array<{ deadline: string | false; reached_datetime: string | false }>,
    nowStr: string,
  ): SlaMetricStats {
    let onTime = 0;
    let closedOverdue = 0;
    let openOverdue = 0;

    for (const r of records) {
      if (!r.deadline) continue;
      if (r.reached_datetime) {
        if (r.reached_datetime <= r.deadline) {
          onTime++;
        } else {
          closedOverdue++;
        }
      } else {
        if (r.deadline < nowStr) {
          openOverdue++;
        }
      }
    }

    const total = onTime + closedOverdue;
    const compliancePct = total > 0 ? Math.round((onTime / total) * 100) : 100;
    return { compliancePct, onTime, closedOverdue, openOverdue };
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
