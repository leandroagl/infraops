import { ArrayUnique, IsArray, IsBoolean, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

export class PatchSlaDigestConfigDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** HH:MM hora local AR, en punto o y media. */
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):(00|30)$/)
  sendTime?: string;

  /** ISO: 1=lunes … 7=domingo. */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(7, { each: true })
  weekdays?: number[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  teamIds?: number[];
}
