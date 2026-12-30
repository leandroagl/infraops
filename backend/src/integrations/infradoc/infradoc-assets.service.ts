import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import { RawInfradocLocation, RawInfradocNetwork } from './router-doc/router-doc.types';
import { tlsAgent } from '../../common/http/tls-agent';

export interface RawInfradocAsset {
  asset_id: string;
  asset_name: string;
  asset_type: string;
  asset_make: string | null;
  asset_os: string | null;
  asset_model: string | null;
  asset_description: string | null;
  interface_ip: string | null;
  interface_name: string | null;
  interface_mac?: string | null;
  interface_network_id?: string | null;
  asset_uri: string | null;
  asset_uri_2: string | null;
  asset_archived_at: string | null;
  asset_specs?: Record<string, unknown> | null;
  asset_serial?: string | null;
  asset_purchase_date?: string | null;
  asset_warranty_expire?: string | null;
  asset_client_id?: string;
  asset_location_id?: string | null;
  tags?: { tag_name: string }[] | null;
}

export interface RawInfradocInterface {
  interface_id: string;
  interface_name: string | null;
  interface_ip: string | null;
  interface_primary: string; // "1" = principal, "0" = secundaria
}

@Injectable()
export class InfradocAssetsService {
  constructor(
    private readonly httpService: HttpService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  async getAssets(infradocClientId: number): Promise<RawInfradocAsset[]> {
    const { url: baseUrl, apiKey, rejectUnauthorized } = await this.integrationConfigService.getInfraDocConfigDecrypted();
    if (!baseUrl || !apiKey) {
      throw new Error('URL y API key de InfraDoc no configuradas');
    }
    const url = `${baseUrl}/api/v1/assets/read.php`;
    const response = await firstValueFrom(
      this.httpService.get(url, {
        headers: { 'X-API-Key': apiKey },
        httpsAgent: tlsAgent(rejectUnauthorized),
        params: { client_id: infradocClientId, limit: 500 },
      }),
    );

    if (response.data.success !== 'True') {
      const msg: string = response.data.message ?? '';
      if (msg.includes('No resource')) return [];
      throw new ServiceUnavailableException(`InfraDoc API error: ${msg}`);
    }

    const data = response.data.data;
    if (!Array.isArray(data)) return [];
    return this.excludeArchived(data as RawInfradocAsset[]);
  }

  async getAsset(assetId: number): Promise<RawInfradocAsset | null> {
    const { url: baseUrl, apiKey, rejectUnauthorized } = await this.integrationConfigService.getInfraDocConfigDecrypted();
    if (!baseUrl || !apiKey) {
      throw new Error('URL y API key de InfraDoc no configuradas');
    }
    const response = await firstValueFrom(
      this.httpService.get(`${baseUrl}/api/v1/assets/read.php`, {
        headers: { 'X-API-Key': apiKey },
        httpsAgent: tlsAgent(rejectUnauthorized),
        params: { asset_id: assetId, limit: 1 },
      }),
    );

    if (response.data.success !== 'True') {
      const msg: string = response.data.message ?? '';
      if (msg.includes('No resource')) return null;
      throw new ServiceUnavailableException(`InfraDoc API error: ${msg}`);
    }
    const data = response.data.data;
    if (!Array.isArray(data)) return null;
    return this.excludeArchived(data as RawInfradocAsset[])[0] ?? null;
  }

  // assets/read solo trae la interfaz primaria (y ninguna si se filtra por asset_id).
  // Las demás (ej. la del BMC) solo llegan por asset_interfaces/read (26.12).
  async getInterfaces(assetId: number): Promise<RawInfradocInterface[]> {
    const { url: baseUrl, apiKey, rejectUnauthorized } = await this.integrationConfigService.getInfraDocConfigDecrypted();
    if (!baseUrl || !apiKey) {
      throw new Error('URL y API key de InfraDoc no configuradas');
    }
    const response = await firstValueFrom(
      this.httpService.get(`${baseUrl}/api/v1/asset_interfaces/read.php`, {
        headers: { 'X-API-Key': apiKey },
        httpsAgent: tlsAgent(rejectUnauthorized),
        params: { asset_id: assetId, limit: 50 },
      }),
    );

    if (response.data.success !== 'True') {
      const msg: string = response.data.message ?? '';
      if (msg.includes('No resource')) return [];
      throw new ServiceUnavailableException(`InfraDoc API error: ${msg}`);
    }
    const data = response.data.data;
    return Array.isArray(data) ? (data as RawInfradocInterface[]) : [];
  }

  async getNetworks(infradocClientId: number): Promise<RawInfradocNetwork[]> {
    const networks = await this.readClientList<RawInfradocNetwork>('networks', infradocClientId);
    return networks.filter((n) => !n.network_archived_at);
  }

  async getLocations(infradocClientId: number): Promise<RawInfradocLocation[]> {
    return this.readClientList<RawInfradocLocation>('locations', infradocClientId);
  }

  /** `<endpoint>/read.php?client_id=X`; 'No resource' → []; otro error → 503. */
  private async readClientList<T>(endpoint: string, infradocClientId: number): Promise<T[]> {
    const { url: baseUrl, apiKey, rejectUnauthorized } = await this.integrationConfigService.getInfraDocConfigDecrypted();
    if (!baseUrl || !apiKey) {
      throw new Error('URL y API key de InfraDoc no configuradas');
    }
    const response = await firstValueFrom(
      this.httpService.get(`${baseUrl}/api/v1/${endpoint}/read.php`, {
        headers: { 'X-API-Key': apiKey },
        httpsAgent: tlsAgent(rejectUnauthorized),
        params: { client_id: infradocClientId, limit: 500 },
      }),
    );

    if (response.data.success !== 'True') {
      const msg: string = response.data.message ?? '';
      if (msg.includes('No resource')) return [];
      throw new ServiceUnavailableException(`InfraDoc API error: ${msg}`);
    }
    const data = response.data.data;
    return Array.isArray(data) ? (data as T[]) : [];
  }

  // Un asset archivado en InfraDoc equivale a eliminado para InfraOps — nunca
  // debe llegar a InfrastructureService ni a la detección de infraestructura.
  private excludeArchived(assets: RawInfradocAsset[]): RawInfradocAsset[] {
    return assets.filter((a) => !a.asset_archived_at);
  }
}
