import { BadGatewayException, BadRequestException, GatewayTimeoutException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { spawn } from 'child_process';
import { join } from 'path';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';
import { InfradocAssetsService } from '../infradoc/infradoc-assets.service';
import { classifyUrls } from '../infradoc/server-doc/server-doc.rules';
import { VmwareHealthResult } from './dto/vmware-health-result.dto';

const TIMEOUT_MS = 30_000;
const GENERIC_ERROR = 'Error al ejecutar el health check de VMware';

/**
 * Mensaje para el cliente a partir del stderr del script: sus errores controlados son una línea
 * (ej. "Error conectando a host:puerto — …"); un traceback (rutas, código) nunca sale de la API.
 * Si el error viene en varias líneas (fault de pyVmomi), se toma la que lo encabeza, no la última.
 */
export function clientErrorFromStderr(stderr: string): string {
  if (stderr.includes('Traceback')) return GENERIC_ERROR;
  const lines = stderr.split('\n').map((l) => l.trim()).filter(Boolean);
  const line = lines.find((l) => /^(Error|Faltan)/.test(l)) ?? lines.at(-1);
  return line?.slice(0, 300) ?? GENERIC_ERROR;
}

@Injectable()
export class VmwareService {
  private readonly logger = new Logger(VmwareService.name);

  constructor(
    private readonly integrationConfigService: IntegrationConfigService,
    private readonly assetsService: InfradocAssetsService,
  ) {}

  /** Health check del ESXi de un asset: la URL de VMware (344–348) sale de InfraDoc, nunca del cliente. */
  async runHealthCheckForAsset(assetId: number, timeoutMs = TIMEOUT_MS): Promise<VmwareHealthResult> {
    const asset = await this.assetsService.getAsset(assetId);
    if (!asset) throw new NotFoundException('Asset no encontrado en InfraDoc');
    const { vmwareUrl } = classifyUrls(asset.asset_uri, asset.asset_uri_2);
    if (!vmwareUrl) throw new BadRequestException('El asset no tiene URL de VMware en InfraDoc');
    return this.runHealthCheck(`${new URL(vmwareUrl.url).hostname}:${vmwareUrl.port}`, timeoutMs);
  }

  /** timeoutMs: 30 s por defecto (mantenimiento de servidores); el control Veeam usa menos para no frenar el drawer. */
  async runHealthCheck(hostUri: string, timeoutMs = TIMEOUT_MS): Promise<VmwareHealthResult> {
    const colonIdx = hostUri.lastIndexOf(':');
    const host = colonIdx > 0 ? hostUri.slice(0, colonIdx) : hostUri;
    const port = colonIdx > 0 ? hostUri.slice(colonIdx + 1) : '443';
    const script = join(process.cwd(), 'collectors', 'vmware', 'vmware_health.py');
    const creds = await this.integrationConfigService.getVmwareConfigDecrypted();

    return new Promise<VmwareHealthResult>((resolve, reject) => {
      // Formato --opt=valor: un host que empiece con "-" no se interpreta como otra opción.
      // Las credenciales van por entorno: en los argumentos las vería cualquiera que liste procesos.
      const proc = spawn('python3', [script, `--host=${host}`, `--port=${port}`], {
        env: { ...process.env, VMWARE_USER: creds.username, VMWARE_PASSWORD: creds.password },
      });
      let stdout = '';
      let stderr = '';
      proc.stdout.on('data', (c: Buffer) => { stdout += c.toString(); });
      proc.stderr.on('data', (c: Buffer) => { stderr += c.toString(); });
      const timer = setTimeout(() => {
        proc.kill('SIGTERM');
        reject(new GatewayTimeoutException(`El host ESXi no respondió en ${Math.round(timeoutMs / 1000)} segundos`));
      }, timeoutMs);
      proc.on('close', (code: number | null) => {
        clearTimeout(timer);
        if (code !== 0) {
          this.logger.warn(`Health check VMware ${host}:${port} salió con código ${code}: ${stderr.trim()}`);
          reject(new BadGatewayException(clientErrorFromStderr(stderr)));
          return;
        }
        try { resolve(JSON.parse(stdout) as VmwareHealthResult); }
        catch { reject(new BadGatewayException('Respuesta inválida del script Python')); }
      });
    });
  }
}
