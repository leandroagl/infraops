import { IsBoolean, IsNumber, IsOptional, IsUUID } from 'class-validator';

export class CreateDeviationOverrideDto {
  @IsUUID()
  clientId: string;

  @IsBoolean()
  enabled: boolean;

  @IsOptional()
  @IsNumber()
  thresholdNumber?: number;
}
