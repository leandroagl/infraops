import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

/** La ficha empieza en enero de 2027: antes no se registraba lo que faltaba al empezar. */
export const TEAM_SHEET_FIRST_YEAR = 2027;

export class TeamMonthDto {
  @Type(() => Number)
  @IsInt()
  @Min(TEAM_SHEET_FIRST_YEAR)
  year: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month: number;
}
