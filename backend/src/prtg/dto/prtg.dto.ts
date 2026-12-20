import { IsBoolean, IsInt, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreatePrtgProbeDto {
  @IsInt()
  probeObjid: number;

  @IsString()
  probeName: string;

  @IsUUID()
  clientId: string;
}

export class UpdatePrtgProbeDto {
  @IsOptional()
  @IsBoolean()
  autoTicket?: boolean;

  @IsOptional()
  @IsUUID()
  clientId?: string;
}

export class MutePrtgSensorDto {
  @IsInt()
  sensorObjid: number;

  @IsString()
  sensorName: string;

  @IsString()
  deviceName: string;

  @IsOptional()
  @IsString()
  reason?: string;
}
