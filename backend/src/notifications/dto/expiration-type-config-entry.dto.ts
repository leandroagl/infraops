import { IsArray, IsBoolean, IsInt, IsOptional, IsString, Min } from 'class-validator';

/** Body de PATCH /notifications/config/:type: config de tickets automáticos de un tipo de vencimiento. */
export class ExpirationTypeConfigEntryDto {
  @IsBoolean()
  enabled: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  helpdeskTeamId: number | null;

  @IsInt()
  @Min(1)
  daysAhead: number;

  @IsArray()
  @IsInt({ each: true })
  tagIds: number[];

  @IsOptional()
  @IsString()
  taskName?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  defaultTimeMinutes?: number | null;

  @IsOptional()
  @IsString()
  ticketDescription?: string | null;

  @IsOptional()
  @IsString()
  timesheetDescription?: string | null;
}
