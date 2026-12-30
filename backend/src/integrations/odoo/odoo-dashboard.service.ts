import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { OdooSystemRpcService } from './odoo-system-rpc.service';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';

export interface SlaMetricStats {
  compliancePct: number;
  onTime: number;
  closedOverdue: number;
  openOverdue: number;
}

export interface FaceStat {
  count: number;
  pct: number;
}

export interface SatisfactionStats {
  satisfactionPct: number | null; // round(happy / total * 100); null si total === 0
  total: number;
  faces: {
    happy: FaceStat; // rating >= 4
    neutral: FaceStat; // rating > 2 && rating < 4
    unhappy: FaceStat; // rating <= 2
  };
}

export interface OpenByStageStats {
  total: number;
  stages: Array<{ name: string; count: number }>;
}

export interface OdooTicketStats {
  createdToday: number;
  createdThisMonth: number;
  closedToday: number;
  closedThisMonth: number;
  openUnassigned: number;
  slaFirstResponse: SlaMetricStats;
  slaResolution: SlaMetricStats;
  satisfaction: SatisfactionStats;
  openByStage: OpenByStageStats;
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

export interface OdooTicketScope {
  teamIds: number[];
  doneStageIds: number[];
  excludedFromOpen: number[]; // hecho ∪ plegadas, sin duplicados
  stageSequences: Map<number, number>;
  firstResponseSlaIds: number[];
  resolutionSlaIds: number[];
}

@Injectable()
export class OdooDashboardService {
  private readonly logger = new Logger(OdooDashboardService.name);

  constructor(
    private readonly systemRpc: OdooSystemRpcService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  /**
   * Equipos, etapas y políticas SLA que definen "tickets abiertos" para el dashboard y el
   * resumen diario de SLA (abiertos = fuera de las etapas hecho y plegadas).
   */
  async resolveTicketScope(): Promise<OdooTicketScope> {
    const cfg = await this.integrationConfigService.getOdooConfigDecrypted();
    const teamIds = this.resolveTeamIds(cfg);
    // El nombre del stage "resuelto" depende del equipo que estemos consultando: el de
    // Soporte ("Solved") cuando hay supportHelpdeskTeamId, el de Mantenimientos ("Hecho")
    // en el fallback. Debe seguir la misma precedencia que resolveTeamIds.
    const doneStageName = cfg.supportHelpdeskTeamId ? cfg.supportStageDoneName : cfg.stageDoneName;

    return this.resolveTicketScopeFor(teamIds, [doneStageName]);
  }

  /** Mismo alcance para equipos elegidos (resumen SLA): cada nombre de doneStageNames cuenta como etapa hecho. */
  async resolveTicketScopeFor(teamIds: number[], doneStageNames: string[]): Promise<OdooTicketScope> {
    // stages (una sola query en vez de 3) + SLA policies en paralelo
    const [{ doneStageIds, foldedStageIds, stageSequences }, slaPolicies] = await Promise.all([
      this.resolveAllStageData(teamIds, doneStageNames),
      this.resolveSlaPoliciesSafe(teamIds),
    ]);

    const { firstResponseSlaIds, resolutionSlaIds } = this.classifySlaIds(slaPolicies, stageSequences);
    const excludedFromOpen = [...new Set([...doneStageIds, ...foldedStageIds])];
    return { teamIds, doneStageIds, excludedFromOpen, stageSequences, firstResponseSlaIds, resolutionSlaIds };
  }

  async getTicketStats(): Promise<OdooTicketStats> {
    // Round 1: alcance (stages + SLA policies)
    const {
      teamIds, doneStageIds, excludedFromOpen, stageSequences, firstResponseSlaIds, resolutionSlaIds,
    } = await this.resolveTicketScope();
    const allSlaIds = [...firstResponseSlaIds, ...resolutionSlaIds];
    const openStageIds = [...stageSequences.keys()].filter(id => !excludedFromOpen.includes(id));

    const { start, end } = this.todayRange();
    const nowStr = this.nowStr();
    const monthStart = this.firstOfMonth(0);
    const nextMonthStart = this.firstOfMonth(1);

    // Round 2: todo en un solo batch paralelo, incluido el query de overdue-por-técnico
    const [
      createdToday, closedToday, openUnassigned,
      ratingsNowRaw,
      unassignedOverdueRaw, overdueOpenRaw,
      firstResponseSlaStatusRaw, resolutionSlaStatusRaw,
      overdueByTechSlaStatusRaw,
      createdThisMonth, closedThisMonth, openByStageRaw,
    ] = await Promise.all([
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['create_date', '>=', start], ['create_date', '<=', end]]], {}),
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['stage_id', 'in', doneStageIds], ['close_date', '>=', start], ['close_date', '<=', end]]], {}),
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['user_id', '=', false], ['stage_id', 'not in', excludedFromOpen]]], {}),
      this.systemRpc.callKw<Array<{ rating: number }>>(
        'rating.rating', 'search_read',
        [[['res_model', '=', 'helpdesk.ticket'], ['consumed', '=', true], ['rating', '>', 0], ['create_date', '>=', monthStart], ['create_date', '<', nextMonthStart]]],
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
      allSlaIds.length > 0
        ? this.systemRpc.callKw<Array<{ ticket_id: [number, string]; sla_id: [number, string] }>>(
            'helpdesk.sla.status', 'search_read',
            [[
              ['sla_id', 'in', allSlaIds],
              ['ticket_id.team_id', 'in', teamIds],
              ['ticket_id.user_id', '!=', false],
              ['reached_datetime', '=', false],
              ['deadline', '<', nowStr],
              ['ticket_id.active', '=', true],
              ['ticket_id.stage_id', 'not in', excludedFromOpen],
            ]],
            { fields: ['ticket_id', 'sla_id'] })
        : Promise.resolve([]),
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['create_date', '>=', monthStart], ['create_date', '<', nextMonthStart]]], {}),
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count',
        [[['team_id', 'in', teamIds], ['stage_id', 'in', doneStageIds], ['close_date', '>=', monthStart], ['close_date', '<', nextMonthStart]]], {}),
      openStageIds.length > 0
        ? this.systemRpc.callKw<Array<{ stage_id: [number, string] | false; __count: number }>>(
            // Odoo 20: read_group ya no acepta `lazy` (y exige agregado explícito); formatted_read_group
            // devuelve la misma forma ({ stage_id: [id, nombre], __count }).
            'helpdesk.ticket', 'formatted_read_group',
            [[['team_id', 'in', teamIds], ['stage_id', 'in', openStageIds]], ['stage_id'], ['__count']],
            {})
        : Promise.resolve([]),
    ]);

    const satisfaction = this.computeSatisfaction(ratingsNowRaw);

    const unassignedOverdue = unassignedOverdueRaw.map(t => ({
      odooId: t.id,
      name: t.name,
      clientName: Array.isArray(t.partner_id) ? t.partner_id[1] : '',
      hoursOverdue: Math.max(0, Math.round((Date.now() - new Date(t.sla_deadline.replace(' ', 'T') + 'Z').getTime()) / 3_600_000)),
    }));

    return {
      createdToday,
      createdThisMonth,
      closedToday,
      closedThisMonth,
      openUnassigned,
      slaFirstResponse: this.computeSlaMetric(firstResponseSlaStatusRaw, nowStr),
      slaResolution: this.computeSlaMetric(resolutionSlaStatusRaw, nowStr),
      satisfaction,
      openByStage: this.buildOpenByStage(openByStageRaw, stageSequences),
      unassignedOverdue,
      overdueByTechnician: this.buildOverdueByTechnician(
        overdueOpenRaw, overdueByTechSlaStatusRaw, firstResponseSlaIds, resolutionSlaIds,
      ),
    };
  }

  private buildOpenByStage(
    rows: Array<{ stage_id: [number, string] | false; __count: number }>,
    stageSequences: Map<number, number>,
  ): OpenByStageStats {
    const stages = rows
      .filter((r): r is { stage_id: [number, string]; __count: number } => Array.isArray(r.stage_id))
      .map(r => ({ id: r.stage_id[0], name: r.stage_id[1], count: r.__count }))
      .sort((a, b) => (stageSequences.get(a.id) ?? 0) - (stageSequences.get(b.id) ?? 0))
      .map(({ name, count }) => ({ name, count }));
    const total = stages.reduce((sum, s) => sum + s.count, 0);
    return { total, stages };
  }

  private buildOverdueByTechnician(
    tickets: Array<{ id: number; user_id: [number, string] }>,
    slaStatuses: Array<{ ticket_id: [number, string]; sla_id: [number, string] }>,
    firstResponseSlaIds: number[],
    resolutionSlaIds: number[],
  ): OdooTicketStats['overdueByTechnician'] {
    const assigned = tickets.filter(t => Array.isArray(t.user_id));
    if (assigned.length === 0) return [];

    const firstResponse = new Set<number>();
    const resolution = new Set<number>();
    for (const st of slaStatuses) {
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
    if (cfg.supportHelpdeskTeamId) return [cfg.supportHelpdeskTeamId];
    if (cfg.helpdeskTeamId) return [cfg.helpdeskTeamId];
    throw new ServiceUnavailableException('Odoo: helpdeskTeamId no configurado');
  }

  private async resolveAllStageData(
    teamIds: number[],
    doneStageNames: string[],
  ): Promise<{ doneStageIds: number[]; foldedStageIds: number[]; stageSequences: Map<number, number> }> {
    const stages = await this.systemRpc.callKw<Array<{ id: number; name: string; sequence: number; fold: boolean }>>(
      'helpdesk.stage', 'search_read',
      [[['team_ids', 'in', teamIds]]],
      { fields: ['id', 'name', 'sequence', 'fold'] },
    );
    return {
      doneStageIds: stages.filter(s => doneStageNames.includes(s.name)).map(s => s.id),
      foldedStageIds: stages.filter(s => s.fold).map(s => s.id),
      stageSequences: new Map(stages.map(s => [s.id, s.sequence])),
    };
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
    // Argentina is UTC-3 (no DST). Subtract 3h to get the local calendar date,
    // then express midnight and end-of-day as UTC bounds.
    const OFFSET_H = 3;
    const localNow = new Date(Date.now() - OFFSET_H * 3_600_000);
    const y = localNow.getUTCFullYear();
    const mo = String(localNow.getUTCMonth() + 1).padStart(2, '0');
    const d = String(localNow.getUTCDate()).padStart(2, '0');
    const nextDay = new Date(Date.UTC(y, localNow.getUTCMonth(), localNow.getUTCDate() + 1));
    const ny = nextDay.getUTCFullYear();
    const nm = String(nextDay.getUTCMonth() + 1).padStart(2, '0');
    const nd = String(nextDay.getUTCDate()).padStart(2, '0');
    return { start: `${y}-${mo}-${d} 03:00:00`, end: `${ny}-${nm}-${nd} 02:59:59` };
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

  private computeSatisfaction(nowRatings: Array<{ rating: number }>): SatisfactionStats {
    const total = nowRatings.length;

    let happy = 0;
    let neutral = 0;
    let unhappy = 0;
    for (const r of nowRatings) {
      if (r.rating >= 4) happy++;
      else if (r.rating <= 2) unhappy++;
      else neutral++;
    }

    const pct = (count: number): number => (total > 0 ? Math.round((count / total) * 100) : 0);

    return {
      satisfactionPct: total > 0 ? Math.round((happy / total) * 100) : null,
      total,
      faces: {
        happy: { count: happy, pct: pct(happy) },
        neutral: { count: neutral, pct: pct(neutral) },
        unhappy: { count: unhappy, pct: pct(unhappy) },
      },
    };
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
