import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { TicketLogFiltersDto } from './ticket-log-filters.dto';

describe('TicketLogFiltersDto', () => {
  it('acepta source=PRTG', () => {
    const dto = plainToInstance(TicketLogFiltersDto, { source: 'PRTG' });
    expect(validateSync(dto)).toHaveLength(0);
  });

  it('rechaza un source desconocido', () => {
    const dto = plainToInstance(TicketLogFiltersDto, { source: 'FOO' });
    expect(validateSync(dto)).not.toHaveLength(0);
  });
});
