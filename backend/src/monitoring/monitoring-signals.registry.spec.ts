import { getCatalogSignals, NETWORK_GROUP_SIGNAL } from './monitoring-signals.registry';

describe('monitoring signals registry', () => {
  // En Admin la fila de una señal numérica muestra solo la frase (no el label):
  // cada frase tiene que decir de qué señal se trata.
  it('gives every PRTG numeric signal a distinct phrase', () => {
    const phrases = getCatalogSignals('PRTG')
      .filter((s) => s.valueType === 'number')
      .map((s) => s.phrase?.before);
    expect(phrases.every(Boolean)).toBe(true);
    expect(new Set(phrases).size).toBe(phrases.length);
  });

  it('names the PRTG condition in the phrase', () => {
    const byKey = new Map(getCatalogSignals('PRTG').map((s) => [s.key, s.phrase?.before ?? '']));
    expect(byKey.get('prtg.sensor_down')).toContain('Down');
    expect(byKey.get('prtg.sensor_warning')).toContain('Warning');
    expect(byKey.get('prtg.device_down')).toContain('Device caído');
    expect(byKey.get('prtg.probe_disconnected')).toContain('Probe sin conexión');
  });
});

describe('network.multiple_alerts', () => {
  it('es una señal booleana del catálogo de Red', () => {
    const signal = getCatalogSignals('NETWORK').find((s) => s.key === NETWORK_GROUP_SIGNAL);
    expect(NETWORK_GROUP_SIGNAL).toBe('network.multiple_alerts');
    expect(signal).toMatchObject({
      source: 'NETWORK', valueType: 'boolean', label: 'Agrupar en un ticket si un cliente tiene más de 1 alerta',
    });
  });
});
