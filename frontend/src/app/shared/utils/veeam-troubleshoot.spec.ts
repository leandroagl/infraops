import { veeamTroubleshoot } from './veeam-troubleshoot';

describe('veeamTroubleshoot', () => {
  it('auth: pide usuario Windows con rol de solo lectura, no administrador', () => {
    const t = veeamTroubleshoot('auth', 'veeam.cliente.com.ar', 9419);
    const text = t.checks.join(' ');
    expect(text).toContain('Veeam Backup Viewer');
    expect(text).not.toContain('Administrator');
  });

  it('timeout: menciona el NAT del puerto configurado', () => {
    const t = veeamTroubleshoot('timeout', 'veeam.cliente.com.ar', 9419);
    expect(t.checks.some(c => c.includes('NAT') && c.includes('9419'))).toBe(true);
  });
});
