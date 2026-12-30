import { computeNasMissing, isNasAsset, nasErrors, nasWarnings, parseDriveCount, parsePositiveNumber } from './nas-doc.rules';
import { NAS_DOC_FIELDS } from './nas-doc.types';

const fullDoc = {
  assetId: 1,
  name: 'NAS-ACME',
  make: 'QNAP',
  model: 'TS-464',
  serial: 'Q238I12345',
  os: 'QTS 5.2',
  purchaseDate: '2022-01-10',
  driveBays: 4,
  drives: 4,
  drivesText: '4 x 4 TB',
  rawTb: 16,
  usableTb: 10.9,
  raid: 'RAID 5',
  ports: 2,
  ip: '192.168.1.20',
  mac: '24:5E:BE:0A:11:22',
  networkName: 'LAN',
  url: 'https://nas.ddns.net:808',
};

describe('parsePositiveNumber', () => {
  it.each([
    [4, 4],
    ['4', 4],
    [' 10.9 ', 10.9],
    ['10,9', 10.9],
  ])('%p → %p', (input, expected) => {
    expect(parsePositiveNumber(input)).toBe(expected);
  });

  it.each([['0'], ['-1'], ['abc'], [''], [null], [undefined]])('%p → null', (input) => {
    expect(parsePositiveNumber(input)).toBeNull();
  });
});

describe('parseDriveCount', () => {
  it.each([
    [4, 4],
    ['4', 4],
    ['2 x 1.8 TB', 2],
    ['2x1.8TB', 2],
    ['2X 1,8 TB', 2],
    ['2 x 1.8 TB + 2 x 4 TB', 4],
    ['2x1.8TB+2x4TB', 4],
    ['3 × 4 TB', 3],
  ])('%p → %p', (input, expected) => {
    expect(parseDriveCount(input)).toBe(expected);
  });

  it.each([['varios'], ['0'], ['0 x 4 TB'], ['2 x 4 TB + varios'], [''], [null], [undefined]])('%p → null', (input) => {
    expect(parseDriveCount(input)).toBeNull();
  });
});

describe('isNasAsset', () => {
  it('acepta asset_type NAS', () => {
    expect(isNasAsset({ asset_type: 'NAS', asset_make: null })).toBe(true);
  });

  it('acepta un Server de marca QNAP (carga legada)', () => {
    expect(isNasAsset({ asset_type: 'Server', asset_make: ' Qnap ' })).toBe(true);
  });

  it('rechaza un Server de otra marca', () => {
    expect(isNasAsset({ asset_type: 'Server', asset_make: 'Dell' })).toBe(false);
  });
});

describe('computeNasMissing', () => {
  it('sin faltantes con la ficha completa', () => {
    expect(computeNasMissing(fullDoc)).toEqual([]);
  });

  it('todos los campos en el orden de NAS_DOC_FIELDS si la ficha está vacía', () => {
    const empty = {
      assetId: 1, name: 'X', make: null, model: null, serial: null, os: null, purchaseDate: null,
      driveBays: null, drives: null, drivesText: null, rawTb: null, usableTb: null, raid: null, ports: null,
      ip: null, mac: null, networkName: null, url: null,
    };
    expect(computeNasMissing(empty)).toEqual([...NAS_DOC_FIELDS]);
    expect(NAS_DOC_FIELDS).toHaveLength(14);
  });

  it('red sin vincular cuenta como faltante network', () => {
    expect(computeNasMissing({ ...fullDoc, networkName: null })).toEqual(['network']);
  });
});

describe('nasErrors', () => {
  it('más discos que bahías', () => {
    expect(nasErrors({ driveBays: 2, drives: 4 })).toEqual(['DRIVES_EXCEED_BAYS']);
  });

  it('discos igual a bahías no es error', () => {
    expect(nasErrors({ driveBays: 4, drives: 4 })).toEqual([]);
  });

  it('sin dato de discos no evalúa', () => {
    expect(nasErrors({ driveBays: 4, drives: null })).toEqual([]);
  });
});

describe('nasWarnings', () => {
  it.each([['https://nas.ddns.net:808'], ['nas.ddns.net:809']])('%p en convención', (url) => {
    expect(nasWarnings(url)).toEqual([]);
  });

  it.each([['https://nas.ddns.net:807'], ['nas.ddns.net:810'], ['nas.ddns.net:8080'], ['https://nas.ddns.net']])(
    '%p fuera de convención',
    (url) => {
      expect(nasWarnings(url)).toEqual(['URL_PORT_CONVENTION']);
    },
  );

  it('sin URL no avisa (ya es faltante)', () => {
    expect(nasWarnings(null)).toEqual([]);
  });
});
