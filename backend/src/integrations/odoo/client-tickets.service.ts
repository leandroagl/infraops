import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Client } from '../../clients/client.entity';
import { monthStartArt } from '../../common/utils/local-time.util';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import { parseOdooDatetime } from '../../sla-digest/sla-digest.format';
import { ClientTicketDto, ClientTicketsDto } from './dto/client-tickets.dto';
import { OdooSystemRpcService } from './odoo-system-rpc.service';

const CLOSED_LIMIT = 100;
/** Etapa de cancelados de Soporte, Laboratorio y Gestiones; la de Mantenimientos sale de la config (stageNotDoneName). */
const CANCELLED_STAGE = 'Cancelled';
const FIELDS = [
  'id', 'name', 'user_id', 'stage_id', 'team_id', 'create_date', 'close_date', 'sla_deadline', 'total_hours_spent',
];

type Many2One = [number, string] | false;

interface OdooTicketRow {
  id: number;
  name: string;
  user_id: Many2One;
  stage_id: Many2One;
  team_id: Many2One;
  create_date: string;
  close_date: string | false;
  sla_deadline: string | false;
  total_hours_spent: number;
}

/** Tickets de Odoo de un cliente, en vivo y solo lectura (drawer de Clientes). */
@Injectable()
export class ClientTicketsService {
  constructor(
    @InjectRepository(Client) private readonly clientRepo: Repository<Client>,
    private readonly systemRpc: OdooSystemRpcService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  async getClientTickets(clientId: string, now: Date = new Date()): Promise<ClientTicketsDto> {
    const client = await this.clientRepo.findOne({ where: { id: clientId } });
    if (!client) throw new NotFoundException('Cliente no encontrado');
    if (client.odooPartnerId === null) return { linked: false, open: [], closed: [], closedTotal: 0 };

    // commercial_partner_id y no partner_id: la mayoría de los tickets está a nombre de un contacto de la empresa.
    const partner = ['commercial_partner_id', '=', client.odooPartnerId];
    const { supportHelpdeskTeamId, stageNotDoneName } = await this.integrationConfigService.getOdooConfigDecrypted();
    // Cerrados del mes en curso, sin los cancelados. Se excluyen por nombre: una etapa de cierre nueva aparece sola.
    const since = monthStartArt(now).toISOString().replace('T', ' ').substring(0, 19);
    const closedDomain = [
      partner, ['stage_id.fold', '=', true],
      ['stage_id.name', 'not in', [stageNotDoneName, CANCELLED_STAGE]], ['close_date', '>=', since],
    ];

    const [open, closed, closedTotal] = await Promise.all([
      this.systemRpc.callKw<OdooTicketRow[]>('helpdesk.ticket', 'search_read',
        [[partner, ['stage_id.fold', '=', false]]], { fields: FIELDS, order: 'create_date asc' }),
      this.systemRpc.callKw<OdooTicketRow[]>('helpdesk.ticket', 'search_read',
        [closedDomain], { fields: FIELDS, order: 'close_date desc', limit: CLOSED_LIMIT }),
      this.systemRpc.callKw<number>('helpdesk.ticket', 'search_count', [closedDomain], {}),
    ]);

    return {
      linked: true,
      open: open.map(r => this.toDto(r, supportHelpdeskTeamId, now)).sort((a, b) =>
        Number(b.slaOverdue) - Number(a.slaOverdue) || a.createdAt.localeCompare(b.createdAt)),
      closed: closed.map(r => this.toDto(r, supportHelpdeskTeamId, now)),
      closedTotal,
    };
  }

  private toDto(r: OdooTicketRow, supportTeamId: number | null, now: Date): ClientTicketDto {
    return {
      id: r.id,
      name: r.name,
      assignee: r.user_id ? r.user_id[1] : null,
      stage: r.stage_id ? r.stage_id[1] : '',
      team: r.team_id && r.team_id[0] !== supportTeamId ? r.team_id[1] : null,
      createdAt: parseOdooDatetime(r.create_date).toISOString(),
      closedAt: r.close_date ? parseOdooDatetime(r.close_date).toISOString() : null,
      slaOverdue: !r.close_date && !!r.sla_deadline && parseOdooDatetime(r.sla_deadline) < now,
      hoursSpent: r.total_hours_spent || 0,
    };
  }
}
