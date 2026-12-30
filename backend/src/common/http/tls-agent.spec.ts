import { tlsAgent } from './tls-agent';

describe('tlsAgent', () => {
  it('verifica el certificado cuando rejectUnauthorized es true', () => {
    expect(tlsAgent(true).options.rejectUnauthorized).toBe(true);
  });

  it('acepta certificados autofirmados cuando rejectUnauthorized es false', () => {
    expect(tlsAgent(false).options.rejectUnauthorized).toBe(false);
  });

  it('reutiliza el mismo agente (pool de conexiones) en cada llamada', () => {
    expect(tlsAgent(true)).toBe(tlsAgent(true));
    expect(tlsAgent(false)).toBe(tlsAgent(false));
    expect(tlsAgent(true)).not.toBe(tlsAgent(false));
  });
});
