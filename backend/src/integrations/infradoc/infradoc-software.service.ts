import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import { tlsAgent } from '../../common/http/tls-agent';

// software_key llega en texto plano: no se declara acá a propósito, para que
// nunca se mapee, se guarde ni se loguee (ver docs/infradoc/api.md).
interface RawInfradocSoftware {
  software_id: string;
  software_name: string;
  software_version: string | null;
  software_type: string | null;
  software_license_type: string | null;
  software_seats: string | null;
  software_expire: string | null;
  software_client_id: string;
  software_archived_at: string | null;
}

export interface SecurityLicense {
  infradocSoftwareId: number;
  productName: string;
  version: string | null;
  licenseType: string | null;
  seats: number | null;
  expiresAt: string | null;
}

const SECURITY_SOFTWARE_TYPE = 'security software';

@Injectable()
export class InfradocSoftwareService {
  constructor(
    private readonly httpService: HttpService,
    private readonly integrationConfigService: IntegrationConfigService,
  ) {}

  async getSecurityLicenses(infradocClientId: number): Promise<SecurityLicense[]> {
    const { url: baseUrl, apiKey, rejectUnauthorized } = await this.integrationConfigService.getInfraDocConfigDecrypted();
    if (!baseUrl || !apiKey) {
      throw new Error('URL y API key de InfraDoc no configuradas');
    }

    const response = await firstValueFrom(
      this.httpService.get(`${baseUrl}/api/v1/software/read.php`, {
        headers: { 'X-API-Key': apiKey },
        httpsAgent: tlsAgent(rejectUnauthorized),
        params: { client_id: infradocClientId, limit: 200 },
      }),
    );

    if (response.data.success !== 'True') {
      const msg: string = response.data.message ?? '';
      if (msg.includes('No resource')) return [];
      throw new ServiceUnavailableException(`InfraDoc API error: ${msg}`);
    }

    const data = response.data.data;
    if (!Array.isArray(data)) return [];

    return (data as RawInfradocSoftware[])
      .filter((s) =>
        !s.software_archived_at
        && String(s.software_client_id) === String(infradocClientId)
        && s.software_type?.trim().toLowerCase() === SECURITY_SOFTWARE_TYPE,
      )
      .map((s) => ({
        infradocSoftwareId: Number(s.software_id),
        productName: s.software_name,
        version: this.emptyToNull(s.software_version),
        licenseType: this.emptyToNull(s.software_license_type),
        seats: this.parseSeats(s.software_seats),
        expiresAt: this.emptyToNull(s.software_expire),
      }));
  }

  private emptyToNull(value: string | null): string | null {
    return value && value.trim() !== '' ? value : null;
  }

  private parseSeats(value: string | null): number | null {
    if (value === null || value.trim() === '') return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 ? n : null;
  }
}
