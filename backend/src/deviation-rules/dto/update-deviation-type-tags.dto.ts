import { IsArray, IsInt } from 'class-validator';

export class UpdateDeviationTypeTagsDto {
  @IsArray()
  @IsInt({ each: true })
  tagIds: number[];
}
