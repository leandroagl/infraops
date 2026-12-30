import * as dns from 'dns';
import * as https from 'https';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { InfradocAssetsService } from '../infradoc-assets.service';
import { haRole } from '../router-doc/router-doc.rules';
import { isNasAsset } from '../nas-doc/nas-doc.rules';
import { classifyUrls, parsePort } from './server-doc.rules';
import { ClassifiedUrl } from './server-doc.types';

export type ProbeError = 'timeout' | 'refused' | 'dns' | 'tls' | 'other';

export interface AccessProbeDto {
  kind: 'vmware' | 'bmc';
  port: number;
  reachable: boolean;
  ms: number | null;
  error?: ProbeError;
}

export interface RouterProbeDto {
  assetId: number;
  reachable: boolean;
  ms: number | null;
  /** IP a la que resuelve el CNAME: master y backup no deben coincidir. */
  resolvedIp: string | null;
  error?: ProbeError;
}

export interface NasProbeDto {
  assetId: number;
  port: number | null;
  reachable: boolean;
  ms: number | null;
  error?: ProbeError;
}

const PROBE_TIMEOUT_MS = 5000;
// BMC y ESXi usan certificados autofirmados: solo se mide si el acceso responde.
const insecureAgent = new https.Agent({ rejectUnauthorized: false });

function errorKind(code: string | undefined): ProbeError {
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') return 'timeout';
  if (code === 'ECONNREFUSED') return 'refused';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'dns';
  if (code && /^(EPROTO|ERR_TLS|ERR_SSL|CERT_|DEPTH_ZERO|UNABLE_TO_VERIFY|SELF_SIGNED)/.test(code)) return 'tls';
  return 'other';
}

function withScheme(url: string): string {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`;
}

/**
 * Prueba si los accesos externos (VMware/BMC) de un asset responden. Recibe el id del
 * asset y lee las URLs de InfraDoc: nunca acepta una URL del cliente (evita SSRF).
 */
@Injectable()
export class AccessProbeService {
  constructor(
    private readonly httpService: HttpService,
    private readonly assetsService: InfradocAssetsService,
  ) {}

  async probeAsset(assetId: number): Promise<AccessProbeDto[]> {
    const asset = await this.assetsService.getAsset(assetId);
    if (!asset) throw new NotFoundException('Asset no encontrado en InfraDoc');

    const { vmwareUrl, bmcUrl } = classifyUrls(asset.asset_uri, asset.asset_uri_2);
    const targets: [AccessProbeDto['kind'], ClassifiedUrl | null][] = [['vmware', vmwareUrl], ['bmc', bmcUrl]];

    return Promise.all(
      targets
        .filter((t): t is [AccessProbeDto['kind'], ClassifiedUrl] => t[1] !== null)
        .map(([kind, target]) => this.probe(kind, target)),
    );
  }

  /** CNAME de un router HA: resuelve DNS (para comparar master/backup) y prueba si responde. */
  async probeRouterAsset(assetId: number): Promise<RouterProbeDto> {
    const asset = await this.assetsService.getAsset(assetId);
    if (!asset) throw new NotFoundException('Asset no encontrado en InfraDoc');
    const uri = asset.asset_uri?.trim();
    if (!haRole(asset.tags) || !uri) throw new BadRequestException('El asset no es un router HA con URL');

    const url = withScheme(uri);
    let resolvedIp: string;
    try {
      resolvedIp = (await dns.promises.lookup(new URL(url).hostname)).address;
    } catch {
      return { assetId, reachable: false, ms: null, resolvedIp: null, error: 'dns' };
    }

    const result = await this.timedGet(url);
    return { assetId, ...result, resolvedIp };
  }

  /** Acceso web del NAS (asset_uri, puertos 808–809 por convención). */
  async probeNasAsset(assetId: number): Promise<NasProbeDto> {
    const asset = await this.assetsService.getAsset(assetId);
    if (!asset) throw new NotFoundException('Asset no encontrado en InfraDoc');
    const uri = asset.asset_uri?.trim();
    if (!isNasAsset(asset) || !uri) throw new BadRequestException('El asset no es un NAS con URL');

    return { assetId, port: parsePort(uri), ...(await this.timedGet(withScheme(uri))) };
  }

  private async probe(kind: AccessProbeDto['kind'], target: ClassifiedUrl): Promise<AccessProbeDto> {
    return { kind, port: target.port, ...(await this.timedGet(withScheme(target.url))) };
  }

  private async timedGet(url: string): Promise<{ reachable: boolean; ms: number | null; error?: ProbeError }> {
    const started = Date.now();
    try {
      await firstValueFrom(
        this.httpService.get(url, {
          timeout: PROBE_TIMEOUT_MS,
          maxRedirects: 0,
          validateStatus: () => true,
          httpsAgent: insecureAgent,
          responseType: 'text',
        }),
      );
      return { reachable: true, ms: Date.now() - started };
    } catch (e) {
      const code = (e as { code?: string }).code;
      return { reachable: false, ms: null, error: errorKind(code) };
    }
  }
}
