import { Request } from 'express';
import { getClientIp } from './client-ip';

describe('getClientIp', () => {
  it('usa req.ip (resuelto por Express según trust proxy)', () => {
    expect(getClientIp({ ip: '10.0.0.5', socket: { remoteAddress: '172.18.0.2' } } as unknown as Request)).toBe('10.0.0.5');
  });

  it('cae a socket.remoteAddress si no hay req.ip', () => {
    expect(getClientIp({ socket: { remoteAddress: '172.18.0.2' } } as unknown as Request)).toBe('172.18.0.2');
  });

  it('devuelve 0.0.0.0 si no hay nada', () => {
    expect(getClientIp({ socket: {} } as unknown as Request)).toBe('0.0.0.0');
  });
});
