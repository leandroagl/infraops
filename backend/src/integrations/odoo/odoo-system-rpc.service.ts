import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { buildOdooClient, rpcCall } from './odoo-rpc.helpers';
import { IntegrationConfigService } from '../../integration-config/integration-config.service';

@Injectable()
export class OdooSystemRpcService {
  /**
   * Máximo de llamadas a Odoo en vuelo a la vez. Odoo SaaS corta con HTTP 429 ante ráfagas
   * (ej. el dashboard dispara ~13 queries juntas); el resto espera en cola.
   */
  static readonly MAX_CONCURRENT = 4;

  private readonly logger = new Logger(OdooSystemRpcService.name);
  private uid: number | null = null;
  private lastSeenVersion = -1;
  private authInFlight: Promise<number> | null = null;
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly integrationConfigService: IntegrationConfigService) {}

  invalidateCache(): void { this.uid = null; }

  private async acquireSlot(): Promise<void> {
    if (this.active < OdooSystemRpcService.MAX_CONCURRENT) {
      this.active++;
      return;
    }
    // El cupo se transfiere directo desde releaseSlot: active no baja ni sube.
    await new Promise<void>((resolve) => this.waiting.push(resolve));
  }

  private releaseSlot(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.active--;
  }

  private async withSlot<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquireSlot();
    try {
      return await fn();
    } finally {
      this.releaseSlot();
    }
  }

  /** Comparte una autenticación en curso entre llamadas paralelas. */
  private ensureAuthenticated(): Promise<number> {
    if (!this.authInFlight) {
      this.authInFlight = this.authenticate().finally(() => { this.authInFlight = null; });
    }
    return this.authInFlight;
  }

  async authenticate(): Promise<number> {
    const cfg = await this.integrationConfigService.getOdooConfigDecrypted();
    const client = buildOdooClient(cfg.url, '/xmlrpc/2/common');
    let uid: number;
    try {
      uid = await rpcCall<number>(client, 'authenticate', [cfg.db, cfg.username, cfg.apiKey, {}]);
    } catch (err) {
      this.logger.error(`Odoo auth failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException(`Odoo auth failed: ${(err as Error).message}`);
    }
    if (!uid) {
      this.logger.error('Odoo auth: uid no recibido');
      throw new ServiceUnavailableException('Odoo auth: uid no recibido');
    }
    this.uid = uid;
    this.lastSeenVersion = this.integrationConfigService.getOdooVersion();
    return uid;
  }

  async callKw<T>(model: string, method: string, args: unknown[], kwargs: Record<string, unknown>): Promise<T> {
    const currentVersion = this.integrationConfigService.getOdooVersion();
    if (this.uid === null || currentVersion !== this.lastSeenVersion) {
      this.uid = await this.ensureAuthenticated();
    }
    const uid = this.uid;
    const cfg = await this.integrationConfigService.getOdooConfigDecrypted();
    const client = buildOdooClient(cfg.url, '/xmlrpc/2/object');
    try {
      return await this.withSlot(() =>
        rpcCall<T>(client, 'execute_kw', [cfg.db, uid, cfg.apiKey, model, method, args, kwargs]));
    } catch (err) {
      this.logger.error(`Odoo RPC ${model}.${method}: ${(err as Error).message}`);
      throw new ServiceUnavailableException(`Odoo RPC ${model}.${method}: ${(err as Error).message}`);
    }
  }
}
