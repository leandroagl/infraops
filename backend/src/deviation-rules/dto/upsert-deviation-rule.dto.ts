import { IsBoolean, IsNumber, IsOptional, IsString } from 'class-validator';

export class UpsertDeviationRuleDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsNumber()
  thresholdNumber?: number;

  @IsOptional()
  @IsString()
  ticketTitle?: string | null;

  @IsOptional()
  @IsString()
  ticketDescription?: string | null;
}
