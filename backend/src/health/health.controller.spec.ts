import { ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  const makeController = (query: jest.Mock) =>
    new HealthController({ query } as unknown as DataSource);

  it('responde ok si la base contesta', async () => {
    const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);

    await expect(makeController(query).check()).resolves.toEqual({ status: 'ok' });
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('responde 503 si la base no contesta', async () => {
    const query = jest.fn().mockRejectedValue(new Error('connection refused'));

    await expect(makeController(query).check()).rejects.toThrow(ServiceUnavailableException);
  });

  it('no usa guard de JWT (lo llama el healthcheck de Docker)', () => {
    expect(Reflect.getMetadata('__guards__', HealthController)).toBeUndefined();
    expect(Reflect.getMetadata('__guards__', HealthController.prototype.check)).toBeUndefined();
  });
});
