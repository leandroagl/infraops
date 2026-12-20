import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class PatchPrtgIntegrationConfigDto {
  @IsOptional()
  @IsString()
  url?: string;

  @IsOptional()
  @IsString()
  apiToken?: string;

  @IsOptional()
  @IsBoolean()
  rejectUnauthorized?: boolean;
}

export class PrtgIntegrationConfigResponseDto {
  url: string;
  apiToken: string;
  rejectUnauthorized: boolean;
  updatedAt: Date | null;
  updatedBy: string | null;
}
