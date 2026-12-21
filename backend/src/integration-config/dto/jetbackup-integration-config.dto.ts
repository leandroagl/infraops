import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class PatchJetbackupIntegrationConfigDto {
  @IsOptional()
  @IsString()
  url?: string;

  @IsOptional()
  @IsString()
  username?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  /** false = acepta certificados autofirmados. */
  @IsOptional()
  @IsBoolean()
  rejectUnauthorized?: boolean;
}

export class JetbackupIntegrationConfigResponseDto {
  url: string;
  username: string;
  apiKey: string;
  rejectUnauthorized: boolean;
  updatedAt: Date | null;
  updatedBy: string | null;
}
