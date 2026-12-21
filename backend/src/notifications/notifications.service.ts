import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { ExpirationItemDto, ExpirationType } from './dto/expiration-item.dto';
import { IntegrationConfigService } from '../integration-config/integration-config.service';
import { tlsAgent } from '../common/http/tls-agent';

interface RawClient     { client_id: string; client_name: string; }
interface RawAsset      { asset_id: string; asset_name: string; asset_make: string | null; asset_model: string | null; asset_serial: string | null; asset_warranty_expire: string | null; asset_client_id: string; asset_archived_at: string | null; }
interface RawCert       { certificate_id: string; certificate_name: string; certificate_expire: string | null; certificate_client_id: string; certificate_archived_at: string | null; }
interface RawDomain     { domain_id: string; domain_name: string; domain_expire: string | null; domain_client_id: string; domain_archived_at: string | null; }
interface RawService    { service_id: string; service_name: string; service_review_due: string | null; service_client_id: string; service_archived_at?: string | null; }
interface RawSoftware   { software_id: string; software_name: string; software_expire: string | null; software_client_id: string; software_archived_at: string | null; }

interface InfradocResponse<T> { success: string; data: T[]; message?: string; }

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  async getExpirations(days?: number): Promise<ExpirationItemDto[]> {
    const { url: baseUrl, apiKey, rejectUnauthorized } = await this.integrationConfigService.getInfraDocConfigDecrypted();
    if (!baseUrl || !apiKey) {
      throw new Error('URL y API key de InfraDoc no configuradas');
    }

    const agent = tlsAgent(rejectUnauthorized);
    const get = <T>(module: string) =>
      firstValueFrom(
        this.httpService.get<InfradocResponse<T>>(
          `${baseUrl}/api/v1/${module}/read.php`,
          { httpsAgent: agent, headers: { 'X-API-Key': apiKey }, params: { limit: 9999 } },
        ),
      );

    const [clientsRes, assetsRes, certsRes, domainsRes, softwareRes, servicesRes] = await Promise.all([
      get<RawClient>('clients'),
      get<RawAsset>('assets'),
      get<RawCert>('certificates'),
      get<RawDomain>('domains'),
      get<RawSoftware>('software'),
      // Services es opcional: un error propio (permisos, módulo ausente) no tira abajo los demás tipos.
      get<RawService>('services').catch((err: unknown) => {
        this.logger.warn(`InfraDoc services no disponible: ${err instanceof Error ? err.message : String(err)}`);
        return null;
      }),
    ]);

    const clientMap = new Map<string, string>();
    for (const c of this.safe(clientsRes.data)) {
      clientMap.set(String(c.client_id), c.client_name);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const items: ExpirationItemDto[] = [];

    for (const r of this.safe(assetsRes.data)) {
      if (!r.asset_id || !r.asset_warranty_expire || !r.asset_client_id || r.asset_archived_at) continue;
      items.push(this.toItem(r.asset_id, 'asset_warranty', r.asset_client_id, r.asset_name, r.asset_warranty_expire, clientMap, today, r.asset_make ?? undefined, r.asset_model ?? undefined, r.asset_serial ?? undefined));
    }
    for (const r of this.safe(certsRes.data)) {
      if (!r.certificate_id || !r.certificate_expire || !r.certificate_client_id || r.certificate_archived_at) continue;
      items.push(this.toItem(r.certificate_id, 'certificate', r.certificate_client_id, r.certificate_name, r.certificate_expire, clientMap, today));
    }
    for (const r of this.safe(domainsRes.data)) {
      if (!r.domain_id || !r.domain_expire || !r.domain_client_id || r.domain_archived_at) continue;
      items.push(this.toItem(r.domain_id, 'domain', r.domain_client_id, r.domain_name, r.domain_expire, clientMap, today));
    }
    for (const r of this.safe(softwareRes.data)) {
      if (!r.software_id || !r.software_expire || !r.software_client_id || r.software_archived_at) continue;
      items.push(this.toItem(r.software_id, 'software', r.software_client_id, r.software_name, r.software_expire, clientMap, today));
    }

    for (const r of this.safeOptional(servicesRes?.data, 'services')) {
      if (!r.service_id || !r.service_review_due || !r.service_client_id || r.service_archived_at) continue;
      items.push(this.toItem(r.service_id, 'service_review', r.service_client_id, r.service_name, r.service_review_due, clientMap, today));
    }

    return this.filterAndSort(items, days);
  }

  /** Como `safe`, pero un error se registra y se trata como vacío (módulos opcionales). */
  private safeOptional<T>(res: InfradocResponse<T> | undefined, module: string): T[] {
    if (!res) return [];
    try {
      return this.safe(res);
    } catch (err) {
      this.logger.warn(`InfraDoc ${module} no disponible: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  private safe<T>(res: InfradocResponse<T>): T[] {
    if (res.success !== 'True') {
      const msg = res.message ?? '';
      // "No resource": el módulo no tiene registros para esta key — es vacío, no un error.
      if (msg.includes('No resource')) return [];
      // Key inválida/vencida, permisos, etc.: no disfrazarlo de "sin vencimientos".
      throw new ServiceUnavailableException(`InfraDoc API error: ${msg || 'respuesta sin éxito'}`);
    }
    return Array.isArray(res.data) ? res.data : [];
  }

  private toItem(
    sourceId: string,
    type: ExpirationType,
    rawClientId: string,
    name: string,
    expireDate: string,
    clientMap: Map<string, string>,
    today: Date,
    make?: string,
    model?: string,
    serial?: string,
  ): ExpirationItemDto {
    const clientId = Number(rawClientId);
    const expire = new Date(expireDate);
    expire.setHours(0, 0, 0, 0);
    const daysUntil = Math.round((expire.getTime() - today.getTime()) / 86_400_000);
    return {
      sourceId: String(sourceId),
      type,
      clientId,
      clientName: clientMap.get(String(clientId)) ?? `Cliente ${clientId}`,
      itemName: name,
      make,
      model,
      serial,
      expireDate,
      daysUntil,
    };
  }

  private filterAndSort(items: ExpirationItemDto[], days?: number): ExpirationItemDto[] {
    const filtered = days !== undefined
      ? items.filter(i => i.daysUntil < 0 || i.daysUntil <= days)
      : items;
    return filtered.sort((a, b) => a.expireDate.localeCompare(b.expireDate));
  }
}
