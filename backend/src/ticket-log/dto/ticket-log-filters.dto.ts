import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import type { TicketLogSource, TicketLogTrigger } from '../odoo-ticket-log.entity';

export const TICKET_LOG_SOURCES: TicketLogSource[] = ['TASK', 'CYCLE', 'DEVIATION', 'BACKUP', 'NETWORK', 'EXPIRATION', 'PRTG'];
export const TICKET_LOG_TRIGGERS: TicketLogTrigger[] = ['MANUAL', 'AUTO'];

export class TicketLogFiltersDto {
  @IsOptional()
  @IsIn(TICKET_LOG_SOURCES)
  source?: TicketLogSource;

  @IsOptional()
  @IsUUID()
  clientId?: string;

  @IsOptional()
  @IsIn(TICKET_LOG_TRIGGERS)
  trigger?: TicketLogTrigger;

  /** Quién lo abrió. */
  @IsOptional()
  @IsUUID()
  userId?: string;

  /** YYYY-MM-DD, inclusive. */
  @IsOptional()
  @IsDateString()
  from?: string;

  /** YYYY-MM-DD, inclusive (todo el día). */
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class TicketLogListQueryDto extends TicketLogFiltersDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 50;
}
