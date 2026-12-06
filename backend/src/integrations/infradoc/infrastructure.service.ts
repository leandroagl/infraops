import { pickBmcInterface } from './server-doc/server-doc.rules';
import { Injectable, NotFoundException } from '@nestjs/common';
import { ClientsService } from '../../clients/clients.service';
import {
  InfradocAssetsService,
  RawInfradocAsset,
  RawInfradocInterface,
} from './infradoc-assets.service';
import {
  ClientInfrastructureDto,
  InfraAssetDto,
} from './dto/client-infrastructure.dto';
import { TaskConfigService } from '../../task-config/task-config.service';
import { InfradocSoftwareService, SecurityLicense } from './infradoc-software.service';
import { TaskType } from '../../tasks/task-type.enum';

export interface UpsAsset {
  assetId: number;
  name: string;
  batteryInstalled: string | null;
  watts: number | null;
  va: number | null;
}

@Injectable()
export class InfrastructureService {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly infradocAssetsService: InfradocAssetsService,
    private readonly taskConfigService: TaskConfigService,
    private readonly infradocSoftwareService: InfradocSoftwareService,
  ) {}

  async getSecurityLicenses(clientId: string): Promise<SecurityLicense[]> {
    const meta = await this.clientsService.findClientMeta(clientId);
    if (!meta) throw new NotFoundException('Cliente no encontrado');
    if (meta.infradocId === null) return [];
    return this.infradocSoftwareService.getSecurityLicenses(meta.infradocId);
  }

  // Assets de tipo UPS del cliente, leídos en vivo de InfraDoc (sin cachear).
  // batteryInstalled/watts/va vienen de asset_specs y degradan a null si faltan.
  async getUpsAssets(clientId: string): Promise<UpsAsset[]> {
    const meta = await this.clientsService.findClientMeta(clientId);
    if (!meta) throw new NotFoundException('Cliente no encontrado');
    if (meta.infradocId === null) return [];

    const raw = await this.infradocAssetsService.getAssets(meta.infradocId);
    const seen = new Set<string>();
    const result: UpsAsset[] = [];

    for (const asset of raw) {
      if ((asset.asset_type ?? '').trim().toLowerCase() !== 'ups') continue;
      if (seen.has(asset.asset_id)) continue;
      seen.add(asset.asset_id);

      const specs = asset.asset_specs ?? {};
      result.push({
        assetId: Number(asset.asset_id),
        name: asset.asset_name,
        batteryInstalled: this.specString(specs['battery_installed']),
        watts: this.specNumber(specs['watts']),
        va: this.specNumber(specs['va']),
      });
    }

    return result;
  }

  private specString(value: unknown): string | null {
    return typeof value === 'string' && value.trim() !== '' ? value : null;
  }

  private specNumber(value: unknown): number | null {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string' && value.trim() !== '') {
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  async getClientInfrastructure(
    clientId: string,
  ): Promise<ClientInfrastructureDto> {
    const meta = await this.clientsService.findClientMeta(clientId);
    if (!meta) throw new NotFoundException('Cliente no encontrado');

    const config = await this.taskConfigService.findOne(
      TaskType.SERVER_HOST_MAINTENANCE,
    );
    const ondraOwnedHosts = config?.ondraOwnedHosts ?? [];

    if (meta.isInternal) {
      return {
        esxiHosts: ondraOwnedHosts.map((name) => this.stubAsset(name)),
        windowsVMs: [],
        domainControllers: [],
        linuxVMs: [],
        nas: [],
        routers: [],
      };
    }

    if (meta.infradocId === null)
      throw new NotFoundException('Cliente no encontrado');

    const raw = await this.infradocAssetsService.getAssets(meta.infradocId);

    const serverIds = [
      ...new Set(
        raw
          .filter((a) => (a.asset_type ?? '').trim().toLowerCase() === 'server')
          .map((a) => a.asset_id),
      ),
    ];

    // assets/read trae solo la interfaz primaria: la del BMC llega por asset_interfaces.
    const settledResults = await Promise.allSettled(
      serverIds.map((id) => this.infradocAssetsService.getInterfaces(Number(id))),
    );

    const bmcMap = new Map<string, { bmcIp: string | null; bmcType: string | null }>();
    serverIds.forEach((id, i) => {
      const r = settledResults[i];
      bmcMap.set(id, this.resolveBmc(r.status === 'fulfilled' ? r.value : []));
    });

    const uriMap = new Map<string, { uri1: string | null; uri2: string | null }>();
    for (const asset of raw) {
      if (!uriMap.has(asset.asset_id)) {
        uriMap.set(asset.asset_id, { uri1: asset.asset_uri ?? null, uri2: asset.asset_uri_2 ?? null });
      }
    }

    const result = this.groupAssets(raw, bmcMap, uriMap);
    result.esxiHosts = result.esxiHosts.filter(
      (h) => !ondraOwnedHosts.includes(h.name),
    );
    return result;
  }

  private stubAsset(name: string): InfraAssetDto {
    return {
      assetId: 0,
      name,
      ip: null,
      bmcIp: null,
      bmcType: null,
      os: null,
      make: null,
      model: null,
      uri1: null,
      uri2: null,
    };
  }

  // La interfaz primaria es la de VMware/host; la del BMC la elige pickBmcInterface.
  private resolveBmc(interfaces: RawInfradocInterface[]): {
    bmcIp: string | null;
    bmcType: string | null;
  } {
    const bmc = pickBmcInterface(interfaces);
    if (!bmc) return { bmcIp: null, bmcType: null };
    const name = bmc.interface_name ?? '';
    return {
      bmcIp: bmc.interface_ip || null,
      bmcType: /ilo|idrac|xclarity/i.test(name) ? name : null,
    };
  }

  private groupAssets(
    raw: RawInfradocAsset[],
    bmcMap: Map<string, { bmcIp: string | null; bmcType: string | null }>,
    uriMap: Map<string, { uri1: string | null; uri2: string | null }>,
  ): ClientInfrastructureDto {
    const result: ClientInfrastructureDto = {
      esxiHosts: [],
      windowsVMs: [],
      domainControllers: [],
      linuxVMs: [],
      nas: [],
      routers: [],
    };

    const seen = new Set<string>();

    for (const asset of raw) {
      if (seen.has(asset.asset_id)) continue;
      seen.add(asset.asset_id);

      const type = (asset.asset_type ?? '').trim().toLowerCase();
      const make = (asset.asset_make ?? '').trim().toLowerCase();
      const os = (asset.asset_os ?? '').trim().toLowerCase();

      if (type === 'server') {
        result.esxiHosts.push(
          this.mapAsset(asset, bmcMap.get(asset.asset_id), uriMap.get(asset.asset_id)),
        );
      } else if (
        type === 'virtual machine' &&
        os.startsWith('windows server')
      ) {
        const description = (asset.asset_description ?? '').toLowerCase();
        if (description.includes('domain controller')) {
          result.domainControllers.push(this.mapAsset(asset));
        } else {
          result.windowsVMs.push(this.mapAsset(asset));
        }
      } else if (type === 'virtual machine' && os !== '' && !os.startsWith('windows server')) {
        result.linuxVMs.push(this.mapAsset(asset));
      } else if (
        type === 'firewall/router' ||
        type === 'router' ||
        type === 'firewall'
      ) {
        result.routers.push(this.mapAsset(asset));
      } else if (type === 'nas' || make === 'qnap') {
        result.nas.push(this.mapAsset(asset));
      }
    }

    return result;
  }

  private mapAsset(
    raw: RawInfradocAsset,
    bmc?: { bmcIp: string | null; bmcType: string | null },
    uriOverride?: { uri1: string | null; uri2: string | null },
  ): InfraAssetDto {
    return {
      assetId: Number(raw.asset_id),
      name: raw.asset_name,
      ip: raw.interface_ip || null,
      bmcIp: bmc?.bmcIp ?? null,
      bmcType: bmc?.bmcType ?? null,
      os: raw.asset_os || null,
      make: raw.asset_make || null,
      model: raw.asset_model || null,
      uri1: uriOverride?.uri1 ?? raw.asset_uri ?? null,
      uri2: uriOverride?.uri2 ?? raw.asset_uri_2 ?? null,
    };
  }
}
