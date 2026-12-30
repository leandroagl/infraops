import { IsString } from 'class-validator';

export class CreateMonitoringTicketDto {
  @IsString()
  itemId: string;
}
