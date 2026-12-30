import { Type } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { AuditAction, AuditResult } from '../audit-action.enum';

export class AuditFiltersDto {
  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsEnum(AuditAction)
  action?: AuditAction;

  @IsOptional()
  @IsEnum(AuditResult)
  result?: AuditResult;

  /** YYYY-MM-DD, inclusive. */
  @IsOptional()
  @IsDateString()
  from?: string;

  /** YYYY-MM-DD, inclusive (todo el día). */
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class AuditListQueryDto extends AuditFiltersDto {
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
