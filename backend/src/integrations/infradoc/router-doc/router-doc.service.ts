import { Injectable, NotFoundException } from '@nestjs/common';
import { ClientsService } from '../../../clients/clients.service';
import { IntegrationConfigService } from '../../../integration-config/integration-config.service';
import { InfradocAssetsService, RawInfradocAsset } from '../infradoc-assets.service';
import { computeNetworkFindings } from './network-doc.rules';
import { computeRouterMissing, haRole, haWarnings, pairHa, routerKind } from './router-doc.rules';
import {
  DocItem,
  HaPairDoc,
  NetworkFinding,
  NetworkSiteDoc,
  RawInfradocLocation,
  RawInfradocNetwork,
  RouterDocEntry,
} from './router-doc.types';

export interface RouterDocDto {
  routers: RouterDocEntry[];
  haPairs: HaPairDoc[];
  networks: NetworkSiteDoc[];
  networkMissing: DocItem[];
  networkErrors: NetworkFinding[];
  networkWarnings: NetworkFinding[];
  /** networks/locations fallaron (assets no): la ficha de redes no se puede evaluar. */
  networkLoadError: boolean;
}

/** Mismo criterio que InfrastructureService para detectar routers. */
const ROUTER_TYPES = ['firewall/router', 'router', 'firewall'];
const MODEM_TYPE = 'modem/ont';

const typeOf = (a: RawInfradocAsset) => (a.asset_type ?? '').trim().toLowerCase();
const text = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null);
const locationIdOf = (v: string | null | undefined): number | null => {
  const n = Number(v);
  return v && Number.isFinite(n) && n !== 0 ? n : null;
};

const EMPTY_DTO: RouterDocDto = {
  routers: [],
  haPairs: [],
  networks: [],
  networkMissing: [],
  networkErrors: [],
  networkWarnings: [],
  networkLoadError: false,
};

/**
 * Ficha de routers (con par HA) y de redes de un cliente, leída en vivo de InfraDoc
 * (regla 3: no se persiste).
 */
@Injectable()
export class RouterDocService {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly assetsService: InfradocAssetsService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  async getForClient(clientId: string): Promise<RouterDocDto> {
    const meta = await this.clientsService.findClientMeta(clientId);
    if (!meta) throw new NotFoundException('Cliente no encontrado');
    if (meta.isInternal) return { ...EMPTY_DTO };
    if (meta.infradocId === null) throw new NotFoundException('Cliente no encontrado');

    const { url: baseUrl } = await this.integrationConfigService.getInfraDocConfigDecrypted();
    const [raw, networksResult, locationsResult] = await Promise.all([
      this.assetsService.getAssets(meta.infradocId),
      this.settle(this.assetsService.getNetworks(meta.infradocId)),
      this.settle(this.assetsService.getLocations(meta.infradocId)),
    ]);

    const routerAssets = raw.filter((a) => ROUTER_TYPES.includes(typeOf(a)));
    const entries = routerAssets.map((a) => this.buildEntry(a, baseUrl));

    const locations: RawInfradocLocation[] = locationsResult ?? [];
    const locationNames = new Map(locations.map((l) => [Number(l.location_id), l.location_name]));
    const locationName = (id: number | null) =>
      id === null ? 'Sin sede' : (locationNames.get(id) ?? `Sede ${id}`);
    const { pairs, singles } = pairHa(entries, locationName);

    if (networksResult === null || locationsResult === null) {
      return { ...EMPTY_DTO, routers: singles, haPairs: pairs, networkLoadError: true };
    }

    const findings = computeNetworkFindings({
      networks: networksResult,
      locations,
      assets: raw
        .filter((a) => text(a.interface_ip))
        .map((a) => ({
          name: a.asset_name,
          type: a.asset_type,
          ip: text(a.interface_ip),
          locationId: locationIdOf(a.asset_location_id),
        })),
      routerIps: routerAssets.map((a) => text(a.interface_ip)).filter((ip): ip is string => ip !== null),
      hasModem: raw.some((a) => typeOf(a) === MODEM_TYPE),
    });

    return {
      routers: singles,
      haPairs: pairs,
      networks: findings.sites,
      networkMissing: findings.missing,
      networkErrors: findings.errors,
      networkWarnings: findings.warnings,
      networkLoadError: false,
    };
  }

  private async settle<T extends RawInfradocNetwork[] | RawInfradocLocation[]>(p: Promise<T>): Promise<T | null> {
    try {
      return await p;
    } catch {
      return null;
    }
  }

  private buildEntry(a: RawInfradocAsset, baseUrl: string): RouterDocEntry {
    const kind = routerKind(a.asset_make);
    const role = kind === 'mikrotik' ? haRole(a.tags) : null;
    const base = {
      assetId: Number(a.asset_id),
      name: a.asset_name,
      kind,
      make: text(a.asset_make),
      model: text(a.asset_model),
      firmware: text(a.asset_os),
      purchaseDate: text(a.asset_purchase_date),
      ip: text(a.interface_ip),
      // URL solo aplica a UniFi (site manager) y HA (CNAME)
      url: kind === 'unifi' || role ? text(a.asset_uri) : null,
      ...(role ? { haRole: role } : {}),
      locationId: locationIdOf(a.asset_location_id),
    };
    return {
      ...base,
      missing: computeRouterMissing(base),
      warnings: kind === 'mikrotik' ? haWarnings(a.asset_description, role) : [],
      infradocUrl: `${baseUrl.replace(/\/$/, '')}/agent/asset.php?client_id=${a.asset_client_id}&asset_id=${a.asset_id}`,
    };
  }
}
