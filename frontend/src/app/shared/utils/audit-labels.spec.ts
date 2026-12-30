import { AUDIT_ACTIONS, AUDIT_RESULTS } from '../../core/models/audit.models';
import { auditActionLabel, auditResultLabel, auditResultState } from './audit-labels';

describe('audit-labels', () => {
  it('toda acción tiene etiqueta en español (no devuelve la clave)', () => {
    for (const a of AUDIT_ACTIONS) {
      expect(auditActionLabel(a)).not.toBe(a);
      expect(auditActionLabel(a).length).toBeGreaterThan(0);
    }
  });

  it('etiquetas clave', () => {
    expect(auditActionLabel('LOGIN')).toBe('Login');
    expect(auditActionLabel('LOGIN_FAILED')).toBe('Login fallido');
    expect(auditActionLabel('LOGIN_LOCKED')).toBe('Cuenta bloqueada');
    expect(auditActionLabel('TOKEN_REUSE')).toBe('Reuso de sesión');
    expect(auditActionLabel('INTEGRATION_CONFIG_UPDATED')).toBe('Integración modificada');
  });

  it('todo resultado tiene etiqueta y estado de color', () => {
    for (const r of AUDIT_RESULTS.filter(x => x !== 'OK')) {
      expect(auditResultLabel(r)).not.toBe(r);
    }
    expect(auditResultLabel('UNAUTHORIZED')).toBe('Rechazado');
    expect(auditResultState('OK')).toBe('ok');
    expect(auditResultState('UNAUTHORIZED')).toBe('crit');
    expect(auditResultState('LOCKED')).toBe('crit');
    expect(auditResultState('ERROR')).toBe('warn');
  });
});
