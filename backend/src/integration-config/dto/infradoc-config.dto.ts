import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class PatchInfraDocConfigDto {
  @IsOptional()
  @IsString()
  url?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  /** false = acepta certificados autofirmados. */
  @IsOptional()
  @IsBoolean()
  rejectUnauthorized?: boolean;
}

export class InfraDocConfigResponseDto {
  url: string;
  apiKey: string;
  rejectUnauthorized: boolean;
  updatedAt: Date | null;
  updatedBy: string | null;
}
