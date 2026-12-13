import { computeUpsMissing, upsWarnings } from './ups-doc.rules';
import { UPS_DOC_FIELDS, UpsDocBase } from './ups-doc.types';

const full: UpsDocBase = {
  make: 'APC',
  model: 'SMT1500',
  serial: 'AS1234',
  purchaseDate: '2024-01-10',
  va: 1500,
  watts: 1000,
  outlets: 8,
  batteryInstalled: '2024-01-10',
  batteryReplace: '2028-01-10',
  ip: '192.168.1.50',
  mac: '00:11:22:33:44:55',
};

const empty: UpsDocBase = {
  make: null, model: null, serial: null, purchaseDate: null,
  va: null, watts: null, outlets: null,
  batteryInstalled: null, batteryReplace: null, ip: null, mac: null,
};

describe('computeUpsMissing', () => {
  it('no falta nada con la ficha completa', () => {
    expect(computeUpsMissing(full)).toEqual([]);
  });

  it('falta todo, en el orden del mínimo documentable', () => {
    expect(computeUpsMissing(empty)).toEqual([...UPS_DOC_FIELDS]);
  });

  it('marca solo los campos vacíos', () => {
    expect(computeUpsMissing({ ...full, mac: null, purchaseDate: null })).toEqual(['purchaseDate', 'mac']);
  });
});

describe('upsWarnings', () => {
  const today = '2026-12-13';

  it('avisa si el reemplazo de batería es hoy', () => {
    expect(upsWarnings('2026-12-13', today)).toEqual(['BATTERY_REPLACE_DUE']);
  });

  it('avisa si el reemplazo de batería ya pasó', () => {
    expect(upsWarnings('2026-12-12', today)).toEqual(['BATTERY_REPLACE_DUE']);
  });

  it('no avisa si el reemplazo es futuro', () => {
    expect(upsWarnings('2027-01-01', today)).toEqual([]);
  });

  it('no avisa sin fecha de reemplazo', () => {
    expect(upsWarnings(null, today)).toEqual([]);
  });

  it('no avisa ni falla con un formato de fecha no ISO', () => {
    expect(upsWarnings('01/06/2025', today)).toEqual([]);
  });

  it('compara solo la fecha cuando viene con hora', () => {
    expect(upsWarnings('2025-06-01T00:00:00', today)).toEqual(['BATTERY_REPLACE_DUE']);
  });
});
