import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ExpirationType } from '../notifications/dto/expiration-item.dto';
import { EXPIRATION_DEFAULT_THRESHOLD_DAYS } from '../monitoring/monitoring-signals.registry';
import { ExpirationTypeSetting } from './expiration-type-setting.entity';

export const EXPIRATION_TYPES: ExpirationType[] = ['asset_warranty', 'certificate', 'domain', 'software', 'service_review'];

export interface ExpirationTypeSettingsEntry {
  enabled: boolean;
  helpdeskTeamId: number | null;
  daysAhead: number;
  tagIds: number[];
  taskName: string | null;
  ticketDescription: string | null;
  timesheetDescription: string | null;
  defaultTimeMinutes: number | null;
}

export type ExpirationTypeSettingsView = ExpirationTypeSettingsEntry & {
  type: ExpirationType;
  autoTicketSince: Date | null;
};

function defaults(type: ExpirationType): ExpirationTypeSettingsView {
  return {
    type,
    enabled: false,
    helpdeskTeamId: null,
    daysAhead: EXPIRATION_DEFAULT_THRESHOLD_DAYS,
    tagIds: [],
    taskName: null,
    ticketDescription: null,
    timesheetDescription: null,
    defaultTimeMinutes: null,
    autoTicketSince: null,
  };
}

function toView(type: ExpirationType, row: ExpirationTypeSetting | null | undefined): ExpirationTypeSettingsView {
  if (!row) return defaults(type);
  return {
    type,
    enabled: row.enabled,
    helpdeskTeamId: row.helpdeskTeamId,
    daysAhead: row.daysAhead,
    tagIds: row.tagIds ?? [],
    taskName: row.taskName,
    ticketDescription: row.ticketDescription,
    timesheetDescription: row.timesheetDescription,
    defaultTimeMinutes: row.defaultTimeMinutes,
    autoTicketSince: row.autoTicketSince,
  };
}

@Injectable()
export class ExpirationSettingsService {
  constructor(
    @InjectRepository(ExpirationTypeSetting)
    private readonly repo: Repository<ExpirationTypeSetting>,
  ) {}

  async getAll(): Promise<ExpirationTypeSettingsView[]> {
    const rows = await this.repo.find();
    return EXPIRATION_TYPES.map((t) => toView(t, rows.find((r) => r.type === t)));
  }

  async get(type: ExpirationType): Promise<ExpirationTypeSettingsView> {
    return toView(type, await this.repo.findOne({ where: { type } }));
  }

  async save(
    type: ExpirationType,
    entry: ExpirationTypeSettingsEntry,
    now: Date = new Date(),
  ): Promise<ExpirationTypeSettingsView> {
    if (!EXPIRATION_TYPES.includes(type)) {
      throw new BadRequestException(`Tipo de vencimiento inválido: ${type}`);
    }
    const existing = await this.repo.findOne({ where: { type } });
    const wasEnabled = existing?.enabled ?? false;
    const autoTicketSince = !entry.enabled
      ? null
      : wasEnabled ? (existing?.autoTicketSince ?? null) : now;

    const saved = await this.repo.save(this.repo.create({
      type,
      enabled: entry.enabled,
      helpdeskTeamId: entry.helpdeskTeamId,
      daysAhead: entry.daysAhead,
      tagIds: entry.tagIds,
      taskName: entry.taskName,
      ticketDescription: entry.ticketDescription,
      timesheetDescription: entry.timesheetDescription,
      defaultTimeMinutes: entry.defaultTimeMinutes,
      autoTicketSince,
    }));
    return toView(type, saved);
  }
}
