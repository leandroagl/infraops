import { Injectable, NotFoundException } from '@nestjs/common';
import { ClientsService } from '../../../clients/clients.service';
import { IntegrationConfigService } from '../../../integration-config/integration-config.service';
import { TaskConfigService } from '../../../task-config/task-config.service';
import { TaskType } from '../../../tasks/task-type.enum';
import { InfradocAssetsService, RawInfradocAsset, RawInfradocInterface } from '../infradoc-assets.service';
import { classifyUrls, computeMissing, hostKind, normalizeBmcType, pickBmcInterface } from './server-doc.rules';
import { DocField, ServerDocDto } from './server-doc.types';

const typeOf = (a: RawInfradocAsset) => (a.asset_type ?? '').trim().toLowerCase();
const text = (v: unknown): string | null =>
  (typeof v === 'string' && v.trim() !== '') || typeof v === 'number' ? String(v).trim() : null;

/**
 * Ficha de documentación de los servidores de un cliente, leída en vivo de InfraDoc
 * (regla 3: no se persiste). Calcula faltantes y avisos contra el mínimo documentable.
 */
@Injectable()
export class ServerDocService {
  constructor(
    private readonly clientsService: ClientsService,
    private readonly assetsService: InfradocAssetsService,
    private readonly taskConfigService: TaskConfigService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  async getForClient(clientId: string): Promise<ServerDocDto[]> {
    const meta = await this.clientsService.findClientMeta(clientId);
    if (!meta) throw new NotFoundException('Cliente no encontrado');
    if (meta.isInternal) return [];
    if (meta.infradocId === null) throw new NotFoundException('Cliente no encontrado');

    const config = await this.taskConfigService.findOne(TaskType.SERVER_HOST_MAINTENANCE);
    const ondraOwnedHosts = config?.ondraOwnedHosts ?? [];
    const { url: baseUrl } = await this.integrationConfigService.getInfraDocConfigDecrypted();

    const raw = await this.assetsService.getAssets(meta.infradocId);
    const servers = raw.filter((a) => typeOf(a) === 'server' && !ondraOwnedHosts.includes(a.asset_name));
    const vms = raw.filter((a) => typeOf(a) === 'virtual machine');

    const interfaces = await Promise.allSettled(
      servers.map((s) => this.assetsService.getInterfaces(Number(s.asset_id))),
    );

    return servers.map((s, i) => {
      const r = interfaces[i];
      return this.buildDoc(s, vms, r.status === 'fulfilled' ? r.value : null, baseUrl);
    });
  }

  private buildDoc(
    s: RawInfradocAsset,
    vms: RawInfradocAsset[],
    ifaces: RawInfradocInterface[] | null,
    baseUrl: string,
  ): ServerDocDto {
    const specs = s.asset_specs ?? {};
    const primary = ifaces?.find((i) => i.interface_primary === '1') ?? null;
    const bmc = ifaces ? pickBmcInterface(ifaces) : null;
    const { vmwareUrl, bmcUrl, warnings } = classifyUrls(s.asset_uri, s.asset_uri_2);
    const hostName = s.asset_name.trim().toLowerCase();

    const base = {
      assetId: Number(s.asset_id),
      name: s.asset_name,
      kind: hostKind(s.asset_os, (s.tags ?? []).map((t) => t.tag_name)),
      make: text(s.asset_make),
      model: text(s.asset_model),
      os: text(s.asset_os),
      serial: text(s.asset_serial),
      cpu: text(specs['cpu']),
      ramGb: text(specs['ram_gb']),
      storage: text(specs['storage']),
      purchaseDate: text(s.asset_purchase_date),
      warrantyExpire: text(s.asset_warranty_expire),
      primaryIp: text(primary?.interface_ip),
      primaryIfaceName: text(primary?.interface_name),
      bmcIp: text(bmc?.interface_ip),
      bmcType: normalizeBmcType(bmc?.interface_name ?? null),
      vmwareUrl,
      bmcUrl,
      linkedVms: vms
        .filter((v) => {
          const host = text(v.asset_specs?.['vm_host']);
          return host !== null && (host === s.asset_id || host.toLowerCase() === hostName);
        })
        .map((v) => v.asset_name),
    };

    // Sin respuesta de asset_interfaces no sabemos si faltan las IPs: no se cuentan.
    const unknown: DocField[] = ifaces === null ? ['primaryIp', 'bmcIp'] : [];
    return {
      ...base,
      missing: computeMissing(base).filter((f) => !unknown.includes(f)),
      warnings,
      infradocUrl: `${baseUrl.replace(/\/$/, '')}/agent/asset.php?client_id=${s.asset_client_id}&asset_id=${s.asset_id}`,
    };
  }
}
