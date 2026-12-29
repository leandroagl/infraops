import { IsDefined, IsEnum } from 'class-validator';
import { TaskType } from '../../tasks/task-type.enum';

export class DocStartDto {
  @IsEnum(TaskType)
  type: TaskType;

  // Mismo docCheck que lleva el payload del log (lista u objeto según el tipo). Solo se cuenta, no se guarda.
  @IsDefined()
  docCheck: unknown;
}
