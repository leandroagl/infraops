import { IsBoolean, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export class UpsertMonitoringRuleDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  autoTicket?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  thresholdNumber?: number;

  @IsOptional()
  @IsString()
  ticketTitle?: string | null;

  @IsOptional()
  @IsString()
  ticketDescription?: string | null;
}

export class CreateMonitoringOverrideDto {
  @IsUUID()
  clientId: string;

  @IsBoolean()
  enabled: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  thresholdNumber?: number;
}

export class UpdateMonitoringOverrideDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  thresholdNumber?: number | null;
}
