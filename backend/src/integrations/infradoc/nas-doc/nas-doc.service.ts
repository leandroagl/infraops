import { Injectable, NotFoundException } from '@nestjs/common';
import { ClientsService } from '../../../clients/clients.service';
import { IntegrationConfigService } from '../../../integration-config/integration-config.service';
import { InfradocAssetsService, RawInfradocAsset } from '../infradoc-assets.service';
import { computeNasMissing, isNasAsset, nasErrors, nasWarnings, parseDriveCount, parsePositiveNumber } from './nas-doc.rules';
import { NasDocBase, NasDocDto } from './nas-doc.types';

const text = (v: unknown): string | null =>
  (typeof v === 'string' && v.trim() !== '') || typeof v === 'number' ? String(v).trim() : null;

/**
 * Ficha de documentación de los NAS de un cliente, leída en vivo de InfraDoc
 * (regla 3: no se persiste). Calcula faltantes, errores y avisos contra el mínimo documentable.
 */
@Injectable()
export class NasDocService {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly assetsService: InfradocAssetsService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  async getForClient(clientId: string): Promise<NasDocDto[]> {
    const meta = await this.clientsService.findClientMeta(clientId);
    if (!meta) throw new NotFoundException('Cliente no encontrado');
    if (meta.isInternal) return [];
    if (meta.infradocId === null) throw new NotFoundException('Cliente no encontrado');

    const { url: baseUrl } = await this.integrationConfigService.getInfraDocConfigDecrypted();
    const [raw, networks] = await Promise.all([
      this.assetsService.getAssets(meta.infradocId),
      this.assetsService.getNetworks(meta.infradocId).catch(() => null),
    ]);
    const networkNames = networks ? new Map(networks.map((n) => [String(n.network_id), n.network_name])) : null;

    return raw.filter(isNasAsset).map((a) => this.buildDoc(a, networkNames, baseUrl));
  }

  private buildDoc(a: RawInfradocAsset, networkNames: Map<string, string> | null, baseUrl: string): NasDocDto {
    const specs = a.asset_specs ?? {};
    const netId = text(a.interface_network_id);
    const base: NasDocBase = {
      assetId: Number(a.asset_id),
      name: a.asset_name,
      make: text(a.asset_make),
      model: text(a.asset_model),
      serial: text(a.asset_serial),
      os: text(a.asset_os),
      purchaseDate: text(a.asset_purchase_date),
      driveBays: parsePositiveNumber(specs['drive_bays']),
      drives: parseDriveCount(specs['drives']),
      drivesText: text(specs['drives']),
      rawTb: parsePositiveNumber(specs['raw_tb']),
      usableTb: parsePositiveNumber(specs['usable_tb']),
      raid: text(specs['raid']),
      ports: parsePositiveNumber(specs['ports']),
      ip: text(a.interface_ip),
      mac: text(a.interface_mac),
      networkName: netId && networkNames ? (networkNames.get(netId) ?? null) : null,
      url: text(a.asset_uri),
    };

    // Sin la lista de redes no sabemos si la red falta: no se cuenta.
    const missing = computeNasMissing(base).filter((f) => f !== 'network' || networkNames !== null);
    return {
      ...base,
      missing,
      errors: nasErrors(base),
      warnings: nasWarnings(base.url),
      infradocUrl: `${baseUrl.replace(/\/$/, '')}/agent/asset.php?client_id=${a.asset_client_id}&asset_id=${a.asset_id}`,
    };
  }
}
