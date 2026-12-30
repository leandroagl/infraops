import { IsBoolean, IsNumber, IsOptional } from 'class-validator';

export class UpdateDeviationOverrideDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsNumber()
  thresholdNumber?: number | null;
}
