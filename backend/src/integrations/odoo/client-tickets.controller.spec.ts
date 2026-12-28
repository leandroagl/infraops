import { ClientTicketsController } from './client-tickets.controller';
import { ClientTicketsService } from './client-tickets.service';

describe('ClientTicketsController', () => {
  it('delega en el service con el id del cliente', async () => {
    const data = { linked: true, open: [], closed: [], closedTotal: 0 };
    const getClientTickets = jest.fn().mockResolvedValue(data);
    const controller = new ClientTicketsController({ getClientTickets } as unknown as ClientTicketsService);
    await expect(controller.getAll('c1')).resolves.toEqual(data);
    expect(getClientTickets).toHaveBeenCalledWith('c1');
  });
});
