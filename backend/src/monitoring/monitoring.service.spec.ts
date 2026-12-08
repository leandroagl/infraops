import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { MonitoringService } from './monitoring.service';
import * as backupBuilder from './builders/backup-items.builder';
import * as networkBuilder from './builders/network-items.builder';
import * as expirationBuilder from './builders/expiration-items.builder';
import type { MonitoringItemDto } from './dto/monitoring-item.dto';

function item(id: string, source: MonitoringItemDto['source']): MonitoringItemDto {
  return {
    id, source, signalKey: 'k', provider: 'p', severity: 'CRIT', clientId: 'c1', clientName: 'C',
    title: 't', subtitle: 's', count: 1, since: null, odooTicketId: null,
    detail: { kind: 'NETWORK', siteName: '', deviceName: '', deviceModel: '', alertType: '', message: '' },
  };
}

describe('MonitoringService', () => {
  let backups: { getAllClientStatuses: jest.Mock };
  let alerts: { getAlerts: jest.Mock };
  let sites: { findEnabled: jest.Mock };
  let expirations: { getExpirationsWithTickets: jest.Mock };
  let integrationConfig: { getOdoo: jest.Mock };
  let tickets: { attachOpenTickets: jest.Mock };
  let clientRepo: { find: jest.Mock };
  let service: MonitoringService;

  beforeEach(() => {
    backups = { getAllClientStatuses: jest.fn().mockResolvedValue([]) };
    alerts = { getAlerts: jest.fn().mockResolvedValue([]) };
    sites = { findEnabled: jest.fn().mockResolvedValue([]) };
    expirations = { getExpirationsWithTickets: jest.fn().mockResolvedValue([]) };
    integrationConfig = { getOdoo: jest.fn().mockResolvedValue({ expirationsTypeConfigs: null }) };
    tickets = { attachOpenTickets: jest.fn().mockImplementation(async (items) => items) };
    clientRepo = { find: jest.fn().mockResolvedValue([]) };
    service = new MonitoringService(
      backups as never, alerts as never, sites as never, expirations as never,
      integrationConfig as never, tickets as never, clientRepo as never,
    );
    jest.restoreAllMocks();
  });

  it('getSource(BACKUP) builds items and passes readOk true to attachOpenTickets', async () => {
    const built = [item('BACKUP:c1:ok', 'BACKUP')];
    jest.spyOn(backupBuilder, 'buildBackupItems').mockReturnValue(built);
    const res = await service.getSource('BACKUP');
    expect(tickets.attachOpenTickets).toHaveBeenCalledWith(built, true);
    expect(res).toMatchObject({ source: 'BACKUP', ok: true, error: null, items: built });
  });

  it('BACKUP read failure returns ok:false and calls attachOpenTickets([], false)', async () => {
    backups.getAllClientStatuses.mockRejectedValue(new Error('veeam caído'));
    const res = await service.getSource('BACKUP');
    expect(res).toMatchObject({ source: 'BACKUP', ok: false, error: 'veeam caído', items: [] });
    expect(tickets.attachOpenTickets).toHaveBeenCalledWith([], false);
  });

  it('NETWORK failure does not propagate', async () => {
    alerts.getAlerts.mockRejectedValue(new Error('sin api key'));
    const res = await service.getSource('NETWORK');
    expect(res).toMatchObject({ source: 'NETWORK', ok: false, error: 'sin api key', items: [] });
    expect(tickets.attachOpenTickets).not.toHaveBeenCalled();
  });

  it('EXPIRATION failure does not propagate', async () => {
    expirations.getExpirationsWithTickets.mockRejectedValue(new Error('infradoc sin respuesta'));
    const res = await service.getSource('EXPIRATION');
    expect(res).toMatchObject({ source: 'EXPIRATION', ok: false, error: 'infradoc sin respuesta', items: [] });
  });

  it('EXPIRATION uses daysAhead from expirationsTypeConfigs, 15 when missing', async () => {
    integrationConfig.getOdoo.mockResolvedValue({
      expirationsTypeConfigs: { domain: { enabled: true, helpdeskTeamId: null, daysAhead: 45, tagIds: [] } },
    });
    clientRepo.find.mockResolvedValue([{ id: 'c1', infradocId: 7 }]);
    const spy = jest.spyOn(expirationBuilder, 'buildExpirationItems').mockReturnValue([]);
    await service.getSource('EXPIRATION');
    expect(expirations.getExpirationsWithTickets).toHaveBeenCalledWith(90);
    const [, thresholds, map] = spy.mock.calls[0];
    expect(thresholds.domain).toBe(45);
    expect(thresholds.certificate).toBe(15);
    expect(thresholds.asset_warranty).toBe(15);
    expect(thresholds.software).toBe(15);
    expect(map.get(7)).toBe('c1');
  });

  it('NETWORK builds items from alerts and enabled sites', async () => {
    const built = [item('NETWORK:a1', 'NETWORK')];
    const spy = jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue(built);
    const res = await service.getSource('NETWORK');
    expect(spy).toHaveBeenCalled();
    expect(res.items).toEqual(built);
  });

  describe('getItem', () => {
    it('finds the item in its source by id prefix', async () => {
      const built = [item('NETWORK:a1', 'NETWORK')];
      jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue(built);
      await expect(service.getItem('NETWORK:a1')).resolves.toEqual(built[0]);
    });

    it('NotFound when the item is not present', async () => {
      jest.spyOn(networkBuilder, 'buildNetworkItems').mockReturnValue([]);
      await expect(service.getItem('NETWORK:zz')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('NotFound for an unknown prefix', async () => {
      await expect(service.getItem('FOO:1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('ServiceUnavailable when the source read failed', async () => {
      alerts.getAlerts.mockRejectedValue(new Error('boom'));
      await expect(service.getItem('NETWORK:a1')).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });
});
