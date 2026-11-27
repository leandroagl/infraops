import { AvControlPayload, AvLicenseEntry } from '../log-item.interface';
import {
  maxLicenseUsagePct,
  minLicenseUsagePct,
  totalActiveDetections,
  totalOfflineDevices,
  totalOutdatedDevices,
} from './av.signals';

function license(overrides: Partial<AvLicenseEntry> = {}): AvLicenseEntry {
  return {
    infradocSoftwareId: 1,
    productName: 'Kaspersky Endpoint Security Cloud',
    licenseType: 'Device',
    seats: 20,
    devicesInConsole: 18,
    offlineDevices: 0,
    offlineHostnames: null,
    decommissionedRemoved: 0,
    outdatedDevices: 0,
    autoResolvedDetections: 0,
    activeDetections: 0,
    activeDetectionsDetail: null,
    ...overrides,
  };
}

function payload(...licenses: AvLicenseEntry[]): AvControlPayload {
  return { type: 'AV_CONTROL', licenses };
}

// El payload es jsonb sin validación estructural: las señales tienen que
// tolerar valores que no respetan la interfaz.
const invalid = (value: unknown) => value as number;

describe('av deviation signals', () => {
  describe('maxLicenseUsagePct', () => {
    it('calcula equipos en consola / licencias contratadas', () => {
      expect(maxLicenseUsagePct(payload(license({ seats: 20, devicesInConsole: 18 })))).toBe(90);
    });

    it('devuelve más de 100 cuando la licencia está excedida', () => {
      expect(maxLicenseUsagePct(payload(license({ seats: 20, devicesInConsole: 25 })))).toBe(125);
    });

    it('toma el máximo entre licencias', () => {
      const p = payload(
        license({ infradocSoftwareId: 1, seats: 20, devicesInConsole: 10 }),
        license({ infradocSoftwareId: 2, seats: 10, devicesInConsole: 12 }),
      );
      expect(maxLicenseUsagePct(p)).toBe(120);
    });

    it('redondea a un decimal', () => {
      expect(maxLicenseUsagePct(payload(license({ seats: 3, devicesInConsole: 2 })))).toBe(66.7);
    });

    it('ignora licencias sin seats, con seats 0 o sin equipos cargados', () => {
      const p = payload(
        license({ infradocSoftwareId: 1, seats: null, devicesInConsole: 50 }),
        license({ infradocSoftwareId: 2, seats: 0, devicesInConsole: 50 }),
        license({ infradocSoftwareId: 3, seats: 10, devicesInConsole: null }),
        license({ infradocSoftwareId: 4, seats: 10, devicesInConsole: 8 }),
      );
      expect(maxLicenseUsagePct(p)).toBe(80);
    });

    it('ignora valores no numéricos o negativos', () => {
      const p = payload(
        license({ infradocSoftwareId: 1, seats: 10, devicesInConsole: invalid('50') }),
        license({ infradocSoftwareId: 2, seats: 10, devicesInConsole: -5 }),
        license({ infradocSoftwareId: 3, seats: 10, devicesInConsole: 5 }),
      );
      expect(maxLicenseUsagePct(p)).toBe(50);
    });

    it('es null si ninguna licencia permite calcular el uso', () => {
      expect(maxLicenseUsagePct(payload(license({ seats: null })))).toBeNull();
    });

    it('es null si no hay licencias', () => {
      expect(maxLicenseUsagePct(payload())).toBeNull();
    });

    it('es null si el payload no trae licenses', () => {
      expect(maxLicenseUsagePct({ type: 'AV_CONTROL' } as AvControlPayload)).toBeNull();
    });
  });

  describe('minLicenseUsagePct', () => {
    it('toma el mínimo entre licencias', () => {
      const p = payload(
        license({ infradocSoftwareId: 1, seats: 20, devicesInConsole: 10 }),
        license({ infradocSoftwareId: 2, seats: 10, devicesInConsole: 12 }),
      );
      expect(minLicenseUsagePct(p)).toBe(50);
    });

    it('0 equipos en consola da 0%, no null', () => {
      expect(minLicenseUsagePct(payload(license({ seats: 10, devicesInConsole: 0 })))).toBe(0);
    });

    it('es null si ninguna licencia permite calcular el uso', () => {
      expect(minLicenseUsagePct(payload(license({ devicesInConsole: null })))).toBeNull();
    });
  });

  describe('totalOfflineDevices', () => {
    it('suma los equipos sin reportar de todas las licencias', () => {
      const p = payload(
        license({ infradocSoftwareId: 1, offlineDevices: 2 }),
        license({ infradocSoftwareId: 2, offlineDevices: 3 }),
      );
      expect(totalOfflineDevices(p)).toBe(5);
    });

    it('0 cargado da 0, no null', () => {
      expect(totalOfflineDevices(payload(license({ offlineDevices: 0 })))).toBe(0);
    });

    it('ignora licencias sin el dato o con valores inválidos', () => {
      const p = payload(
        license({ infradocSoftwareId: 1, offlineDevices: null }),
        license({ infradocSoftwareId: 2, offlineDevices: invalid('x') }),
        license({ infradocSoftwareId: 3, offlineDevices: 1.5 }),
        license({ infradocSoftwareId: 4, offlineDevices: 4 }),
      );
      expect(totalOfflineDevices(p)).toBe(4);
    });

    it('es null si ninguna licencia tiene el dato cargado', () => {
      expect(totalOfflineDevices(payload(license({ offlineDevices: null })))).toBeNull();
    });

    it('es null si no hay licencias', () => {
      expect(totalOfflineDevices(payload())).toBeNull();
    });
  });

  describe('totalOutdatedDevices', () => {
    it('suma los equipos con bases desactualizadas', () => {
      const p = payload(
        license({ infradocSoftwareId: 1, outdatedDevices: 1 }),
        license({ infradocSoftwareId: 2, outdatedDevices: 6 }),
      );
      expect(totalOutdatedDevices(p)).toBe(7);
    });

    it('es null si ninguna licencia tiene el dato cargado', () => {
      expect(totalOutdatedDevices(payload(license({ outdatedDevices: null })))).toBeNull();
    });
  });

  describe('totalActiveDetections', () => {
    it('suma solo las detecciones activas, no las resueltas automáticamente', () => {
      const p = payload(
        license({ infradocSoftwareId: 1, activeDetections: 1, autoResolvedDetections: 40 }),
        license({ infradocSoftwareId: 2, activeDetections: 2, autoResolvedDetections: 3 }),
      );
      expect(totalActiveDetections(p)).toBe(3);
    });

    it('es 0 con detecciones resueltas automáticamente y ninguna activa', () => {
      expect(totalActiveDetections(payload(license({ activeDetections: 0, autoResolvedDetections: 12 })))).toBe(0);
    });

    it('es null si ninguna licencia tiene el dato cargado', () => {
      expect(totalActiveDetections(payload(license({ activeDetections: null })))).toBeNull();
    });
  });
});
