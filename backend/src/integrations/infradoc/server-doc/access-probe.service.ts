import * as https from 'https';
import { Injectable, NotFoundException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { InfradocAssetsService } from '../infradoc-assets.service';
import { classifyUrls } from './server-doc.rules';
import { ClassifiedUrl } from './server-doc.types';

export type ProbeError = 'timeout' | 'refused' | 'dns' | 'tls' | 'other';

export interface AccessProbeDto {
  kind: 'vmware' | 'bmc';
  port: number;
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

  private async probe(kind: AccessProbeDto['kind'], target: ClassifiedUrl): Promise<AccessProbeDto> {
    const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(target.url) ? target.url : `https://${target.url}`;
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
      return { kind, port: target.port, reachable: true, ms: Date.now() - started };
    } catch (e) {
      const code = (e as { code?: string }).code;
      return { kind, port: target.port, reachable: false, ms: null, error: errorKind(code) };
    }
  }
}
