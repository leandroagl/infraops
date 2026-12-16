import {
  IsString, IsOptional, IsInt, Min, IsArray, IsBoolean, IsObject,
} from 'class-validator';
import { ExpirationTypeConfigEntryDto } from '../../notifications/dto/expiration-type-config-entry.dto';

export class PatchOdooConfigDto {
  @IsOptional()
  @IsString()
  url?: string;

  @IsOptional()
  @IsString()
  db?: string;

  @IsOptional()
  @IsString()
  username?: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  helpdeskTeamId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  supportHelpdeskTeamId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  expirationsHelpdeskTeamId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  expirationsTicketDaysAhead?: number;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  expirationsTagIds?: number[];

  @IsOptional()
  @IsString()
  stageInProgressName?: string;

  @IsOptional()
  @IsString()
  stageNotDoneName?: string;

  @IsOptional()
  @IsString()
  stageDoneName?: string;

  @IsOptional()
  @IsString()
  supportStageDoneName?: string;

  // Diccionario por ExpirationType (asset_warranty/certificate/domain/software), no un
  // objeto único — @ValidateNested + @Type no soportan validar cada valor de un Record,
  // terminan tratando el diccionario entero como una sola instancia. Se valida a mano
  // en IntegrationConfigService.patchOdoo().
  @IsOptional()
  @IsObject()
  expirationsTypeConfigs?: Record<string, ExpirationTypeConfigEntryDto>;
}

export class OdooConfigResponseDto {
  url: string;
  db: string;
  username: string;
  apiKey: string;
  helpdeskTeamId: number;
  supportHelpdeskTeamId: number | null;
  expirationsHelpdeskTeamId: number;
  expirationsTicketDaysAhead: number;
  expirationsTagIds: number[];
  expirationsTypeConfigs: Record<string, {
    enabled: boolean;
    helpdeskTeamId: number | null;
    daysAhead: number;
    tagIds: number[];
  }> | null;
  stageInProgressName: string;
  stageNotDoneName: string;
  stageDoneName: string;
  supportStageDoneName: string;
  updatedAt: Date | null;
  updatedBy: string | null;
}
