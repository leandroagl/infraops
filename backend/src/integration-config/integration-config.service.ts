import * as https from 'https';
import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { OdooConfig } from './entities/odoo-config.entity';
import { InfraDocConfig } from './entities/infradoc-config.entity';
import { VmwareConfig } from './entities/vmware-config.entity';
import { VeeamConfig } from './entities/veeam-config.entity';
import { JetbackupConfig } from './entities/jetbackup-config.entity';
import { AcronisConfig } from './entities/acronis-config.entity';
import { UnifiConfig } from './entities/unifi-config.entity';
import { UnifiLocalConfig } from './entities/unifi-local-config.entity';
import { PatchAcronisIntegrationConfigDto, AcronisIntegrationConfigResponseDto } from './dto/acronis-integration-config.dto';
import { PatchUnifiIntegrationConfigDto, UnifiIntegrationConfigResponseDto } from './dto/unifi-integration-config.dto';
import { PatchUnifiLocalIntegrationConfigDto, UnifiLocalIntegrationConfigResponseDto } from './dto/unifi-local-integration-config.dto';
import { PatchOdooConfigDto, OdooConfigResponseDto } from './dto/odoo-config.dto';
import { PatchInfraDocConfigDto, InfraDocConfigResponseDto } from './dto/infradoc-config.dto';
import { PatchVmwareConfigDto, VmwareConfigResponseDto } from './dto/vmware-config.dto';
import { PatchVeeamIntegrationConfigDto, VeeamIntegrationConfigResponseDto } from './dto/veeam-integration-config.dto';
import { PatchJetbackupIntegrationConfigDto, JetbackupIntegrationConfigResponseDto } from './dto/jetbackup-integration-config.dto';
import { encrypt, decrypt, isMasked, MASK } from './crypto.util';
import { buildOdooClient, rpcCall } from '../integrations/odoo/odoo-rpc.helpers';

@Injectable()
export class IntegrationConfigService {
  private odooVersion = 0;

  constructor(
    @InjectRepository(OdooConfig)     private readonly odooRepo:          Repository<OdooConfig>,
    @InjectRepository(InfraDocConfig) private readonly infradocRepo:      Repository<InfraDocConfig>,
    @InjectRepository(VmwareConfig)   private readonly vmwareRepo:        Repository<VmwareConfig>,
    @InjectRepository(VeeamConfig)    private readonly veeamIntegrationRepo: Repository<VeeamConfig>,
    @InjectRepository(JetbackupConfig) private readonly jetbackupRepo:     Repository<JetbackupConfig>,
    @InjectRepository(AcronisConfig)  private readonly acronisRepo:       Repository<AcronisConfig>,
    @InjectRepository(UnifiConfig)    private readonly unifiRepo:         Repository<UnifiConfig>,
    @InjectRepository(UnifiLocalConfig) private readonly unifiLocalRepo:   Repository<UnifiLocalConfig>,
    private readonly configService: ConfigService,
    private readonly httpService: HttpService,
  ) {}

  private get encryptKey(): string {
    return this.configService.get<string>('INTEGRATIONS_ENCRYPT_KEY', '');
  }

  private safeEncrypt(plaintext: string): string {
    try {
      return encrypt(plaintext, this.encryptKey);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
  }

  // ── Version tracking (permite a OdooSystemRpcService invalidar uid cache) ──
  getOdooVersion(): number { return this.odooVersion; }
  incrementOdooVersion(): void { this.odooVersion++; }

  // ── ODOO ──

  async getOdoo(): Promise<OdooConfigResponseDto> {
    const row = await this.odooRepo.findOne({ where: { id: 1 } });
    if (!row) {
      return {
        url: this.configService.get('ODOO_URL', ''),
        db: this.configService.get('ODOO_DB', ''),
        username: this.configService.get('ODOO_USERNAME', ''),
        apiKey: MASK,
        helpdeskTeamId: parseInt(this.configService.get('ODOO_HELPDESK_TEAM_ID', '0'), 10),
        supportHelpdeskTeamId: null,
        expirationsHelpdeskTeamId: parseInt(this.configService.get('ODOO_EXPIRATIONS_HELPDESK_TEAM_ID', '0'), 10),
        expirationsTicketDaysAhead: 30,
        expirationsTagIds: [],
        expirationsTypeConfigs: null,
        stageInProgressName: '',
        stageNotDoneName: '',
        stageDoneName: '',
        supportStageDoneName: '',
        updatedAt: null,
        updatedBy: null,
      };
    }
    return {
      url: row.url ?? '', db: row.db ?? '', username: row.username ?? '',
      apiKey: MASK, helpdeskTeamId: row.helpdeskTeamId ?? 0,
      supportHelpdeskTeamId: row.supportHelpdeskTeamId ?? null,
      expirationsHelpdeskTeamId: row.expirationsHelpdeskTeamId ?? 0,
      expirationsTicketDaysAhead: row.expirationsTicketDaysAhead ?? 30,
      expirationsTagIds: row.expirationsTagIds ?? [],
      expirationsTypeConfigs: row.expirationsTypeConfigs ?? null,
      stageInProgressName: row.stageInProgressName ?? '',
      stageNotDoneName: row.stageNotDoneName ?? '',
      stageDoneName: row.stageDoneName ?? '',
      supportStageDoneName: row.supportStageDoneName ?? '',
      updatedAt: row.updatedAt, updatedBy: row.updatedBy,
    };
  }

  async getOdooPublic(): Promise<{ ticketsBaseUrl: string }> {
    const cfg = await this.getOdoo();
    return { ticketsBaseUrl: `${cfg.url}/odoo/helpdesk/${cfg.helpdeskTeamId}/tickets` };
  }

  async patchOdoo(dto: PatchOdooConfigDto, updatedBy: string): Promise<OdooConfigResponseDto> {
    const existing = (await this.odooRepo.findOne({ where: { id: 1 } })) ?? new OdooConfig();
    existing.id = 1;
    if (dto.url !== undefined)            existing.url            = dto.url.trim();
    if (dto.db !== undefined)             existing.db             = dto.db.trim();
    if (dto.username !== undefined)       existing.username       = dto.username.trim();
    if (dto.helpdeskTeamId !== undefined)         existing.helpdeskTeamId         = dto.helpdeskTeamId;
    if (dto.supportHelpdeskTeamId !== undefined)  existing.supportHelpdeskTeamId  = dto.supportHelpdeskTeamId;
    if (dto.expirationsHelpdeskTeamId !== undefined) existing.expirationsHelpdeskTeamId = dto.expirationsHelpdeskTeamId;
    if (dto.expirationsTicketDaysAhead !== undefined) existing.expirationsTicketDaysAhead = dto.expirationsTicketDaysAhead;
    if (dto.expirationsTagIds !== undefined) existing.expirationsTagIds = dto.expirationsTagIds;
    if (dto.expirationsTypeConfigs !== undefined) {
      this.validateExpirationTypeConfigs(dto.expirationsTypeConfigs);
      existing.expirationsTypeConfigs = dto.expirationsTypeConfigs as Record<string, {
        enabled: boolean; helpdeskTeamId: number | null; daysAhead: number; tagIds: number[];
        taskName?: string | null; defaultTimeMinutes?: number | null;
        ticketDescription?: string | null; timesheetDescription?: string | null;
      }>;
    }
    if (dto.stageInProgressName !== undefined) existing.stageInProgressName = dto.stageInProgressName;
    if (dto.stageNotDoneName !== undefined)    existing.stageNotDoneName    = dto.stageNotDoneName;
    if (dto.stageDoneName !== undefined)       existing.stageDoneName       = dto.stageDoneName;
    if (dto.supportStageDoneName !== undefined) existing.supportStageDoneName = dto.supportStageDoneName;
    if (dto.apiKey !== undefined && !isMasked(dto.apiKey) && dto.apiKey.trim() !== '') {
      existing.apiKey = this.safeEncrypt(dto.apiKey.trim());
    }
    if (!existing.apiKey) {
      const envKey = this.configService.get<string>('ODOO_API_KEY', '');
      if (envKey) existing.apiKey = this.safeEncrypt(envKey);
    }
    existing.updatedBy = updatedBy;
    await this.odooRepo.save(existing);
    this.incrementOdooVersion();
    return this.getOdoo();
  }

  // class-validator no valida cada valor de un Record<string, T> de forma nativa
  // (ver comentario en el DTO) — se valida la forma acá antes de persistir.
  private validateExpirationTypeConfigs(
    configs: Record<string, {
      enabled: boolean; helpdeskTeamId: number | null; daysAhead: number; tagIds: number[];
      taskName?: string | null; defaultTimeMinutes?: number | null;
      ticketDescription?: string | null; timesheetDescription?: string | null;
    }>,
  ): void {
    for (const [key, entry] of Object.entries(configs)) {
      if (typeof entry.enabled !== 'boolean') {
        throw new BadRequestException(`expirationsTypeConfigs.${key}.enabled debe ser un valor booleano`);
      }
      if (!Number.isInteger(entry.daysAhead) || entry.daysAhead < 1) {
        throw new BadRequestException(`expirationsTypeConfigs.${key}.daysAhead debe ser un entero mayor o igual a 1`);
      }
      if (entry.helpdeskTeamId !== null && (!Number.isInteger(entry.helpdeskTeamId) || entry.helpdeskTeamId < 1)) {
        throw new BadRequestException(`expirationsTypeConfigs.${key}.helpdeskTeamId debe ser null o un entero mayor o igual a 1`);
      }
      if (!Array.isArray(entry.tagIds) || !entry.tagIds.every((t) => Number.isInteger(t))) {
        throw new BadRequestException(`expirationsTypeConfigs.${key}.tagIds debe ser un array de enteros`);
      }
      if (entry.defaultTimeMinutes != null && (!Number.isInteger(entry.defaultTimeMinutes) || entry.defaultTimeMinutes < 1)) {
        throw new BadRequestException(`expirationsTypeConfigs.${key}.defaultTimeMinutes debe ser null o un entero mayor o igual a 1`);
      }
    }
  }

  async getOdooConfigDecrypted(): Promise<{
    url: string; db: string; username: string; apiKey: string; helpdeskTeamId: number;
    supportHelpdeskTeamId: number | null;
    expirationsHelpdeskTeamId: number; expirationsTicketDaysAhead: number; expirationsTagIds: number[];
    expirationsTypeConfigs: Record<string, {
      enabled: boolean; helpdeskTeamId: number | null; daysAhead: number; tagIds: number[];
      taskName?: string | null; defaultTimeMinutes?: number | null;
      ticketDescription?: string | null; timesheetDescription?: string | null;
    }> | null;
    stageInProgressName: string; stageNotDoneName: string; stageDoneName: string;
    supportStageDoneName: string;
  }> {
    const row = await this.odooRepo.findOne({ where: { id: 1 } });
    if (!row) {
      return {
        url:            this.configService.get('ODOO_URL', ''),
        db:             this.configService.get('ODOO_DB', ''),
        username:       this.configService.get('ODOO_USERNAME', ''),
        apiKey:         this.configService.get('ODOO_API_KEY', ''),
        helpdeskTeamId: parseInt(this.configService.get('ODOO_HELPDESK_TEAM_ID', '0'), 10),
        supportHelpdeskTeamId: null,
        expirationsHelpdeskTeamId: parseInt(this.configService.get('ODOO_EXPIRATIONS_HELPDESK_TEAM_ID', '0'), 10),
        expirationsTicketDaysAhead: 30,
        expirationsTagIds: [],
        expirationsTypeConfigs: null,
        stageInProgressName: 'En curso',
        stageNotDoneName:    'No realizadas',
        stageDoneName:       'Hecho',
        supportStageDoneName: 'Solved',
      };
    }
    return {
      url:            row.url      ?? '',
      db:             row.db       ?? '',
      username:       row.username ?? '',
      apiKey:         row.apiKey   ? decrypt(row.apiKey, this.encryptKey) : '',
      helpdeskTeamId: row.helpdeskTeamId ?? 0,
      supportHelpdeskTeamId: row.supportHelpdeskTeamId ?? null,
      expirationsHelpdeskTeamId: row.expirationsHelpdeskTeamId ?? 0,
      expirationsTicketDaysAhead: row.expirationsTicketDaysAhead ?? 30,
      expirationsTagIds: row.expirationsTagIds ?? [],
      expirationsTypeConfigs: row.expirationsTypeConfigs ?? null,
      stageInProgressName: row.stageInProgressName || 'En curso',
      stageNotDoneName:    row.stageNotDoneName    || 'No realizadas',
      stageDoneName:       row.stageDoneName        || 'Hecho',
      supportStageDoneName: row.supportStageDoneName || 'Solved',
    };
  }

  async testOdoo(): Promise<{ ok: boolean; message: string }> {
    try {
      const cfg = await this.getOdooConfigDecrypted();
      const client = buildOdooClient(cfg.url, '/xmlrpc/2/common');
      const uid = await rpcCall<number>(client, 'authenticate', [cfg.db, cfg.username, cfg.apiKey, {}]);
      if (!uid) return { ok: false, message: 'Autenticación fallida: credenciales incorrectas' };
      return { ok: true, message: 'Conexión exitosa' };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  // ── INFRADOC ──

  async getInfraDoc(): Promise<InfraDocConfigResponseDto> {
    const row = await this.infradocRepo.findOne({ where: { id: 1 } });
    if (!row) return { url: this.configService.get('INFRADOC_URL', ''), apiKey: MASK, updatedAt: null, updatedBy: null };
    return { url: row.url ?? '', apiKey: MASK, updatedAt: row.updatedAt, updatedBy: row.updatedBy };
  }

  async patchInfraDoc(dto: PatchInfraDocConfigDto, updatedBy: string): Promise<InfraDocConfigResponseDto> {
    const existing = (await this.infradocRepo.findOne({ where: { id: 1 } })) ?? new InfraDocConfig();
    existing.id = 1;
    if (dto.url !== undefined) existing.url = dto.url.trim();
    if (dto.apiKey !== undefined && !isMasked(dto.apiKey) && dto.apiKey.trim() !== '') {
      existing.apiKey = this.safeEncrypt(dto.apiKey.trim());
    }
    if (!existing.apiKey) {
      const envKey = this.configService.get<string>('INFRADOC_API_KEY', '');
      if (envKey) existing.apiKey = this.safeEncrypt(envKey);
    }
    existing.updatedBy = updatedBy;
    await this.infradocRepo.save(existing);
    return this.getInfraDoc();
  }

  async getInfraDocConfigDecrypted(): Promise<{ url: string; apiKey: string }> {
    const row = await this.infradocRepo.findOne({ where: { id: 1 } });
    if (!row) return { url: this.configService.get('INFRADOC_URL', ''), apiKey: this.configService.get('INFRADOC_API_KEY', '') };
    return { url: row.url ?? '', apiKey: row.apiKey ? decrypt(row.apiKey, this.encryptKey) : '' };
  }

  async testInfraDoc(): Promise<{ ok: boolean; message: string }> {
    try {
      const cfg = await this.getInfraDocConfigDecrypted();
      // Sin client_id (26.12: client_id=0 significa "registros sin cliente", no "todos"),
      // así assets/read lista lo que la key ve y confirma que el agente tiene acceso real.
      const res = await firstValueFrom(
        this.httpService.get(`${cfg.url}/api/v1/assets/read.php`, {
          headers: { 'X-API-Key': cfg.apiKey },
          params: { limit: 1 },
        }),
      );
      if (res.data?.success !== 'True') {
        return { ok: false, message: res.data?.message ?? 'InfraDoc respondió sin éxito' };
      }
      return { ok: true, message: 'Conexión exitosa' };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  // ── VMWARE ──

  async getVmware(): Promise<VmwareConfigResponseDto> {
    const row = await this.vmwareRepo.findOne({ where: { id: 1 } });
    if (!row) return { username: this.configService.get('VMWARE_USER', ''), password: MASK, updatedAt: null, updatedBy: null };
    return { username: row.username ?? '', password: MASK, updatedAt: row.updatedAt, updatedBy: row.updatedBy };
  }

  async patchVmware(dto: PatchVmwareConfigDto, updatedBy: string): Promise<VmwareConfigResponseDto> {
    const existing = (await this.vmwareRepo.findOne({ where: { id: 1 } })) ?? new VmwareConfig();
    existing.id = 1;
    if (dto.username !== undefined) existing.username = dto.username.trim();
    if (dto.password !== undefined && !isMasked(dto.password) && dto.password.trim() !== '') {
      existing.password = this.safeEncrypt(dto.password.trim());
    }
    if (!existing.password) {
      const envPass = this.configService.get<string>('VMWARE_PASS', '');
      if (envPass) existing.password = this.safeEncrypt(envPass);
    }
    existing.updatedBy = updatedBy;
    await this.vmwareRepo.save(existing);
    return this.getVmware();
  }

  async getVmwareConfigDecrypted(): Promise<{ username: string; password: string }> {
    const row = await this.vmwareRepo.findOne({ where: { id: 1 } });
    if (!row) return { username: this.configService.get('VMWARE_USER', ''), password: this.configService.get('VMWARE_PASS', '') };
    return { username: row.username ?? '', password: row.password ? decrypt(row.password, this.encryptKey) : '' };
  }

  async testVmware(): Promise<{ ok: boolean; message: string }> {
    return { ok: true, message: 'Credenciales guardadas. Se verificarán en el próximo health check de ESXi.' };
  }

  // ── VEEAM ──

  async getVeeam(): Promise<VeeamIntegrationConfigResponseDto> {
    const row = await this.veeamIntegrationRepo.findOne({ where: { id: 1 } });
    if (!row) return { username: this.configService.get('VEEAM_USER', ''), password: MASK, updatedAt: null, updatedBy: null };
    return { username: row.username ?? '', password: MASK, updatedAt: row.updatedAt, updatedBy: row.updatedBy };
  }

  async patchVeeam(dto: PatchVeeamIntegrationConfigDto, updatedBy: string): Promise<VeeamIntegrationConfigResponseDto> {
    const existing = (await this.veeamIntegrationRepo.findOne({ where: { id: 1 } })) ?? new VeeamConfig();
    existing.id = 1;
    if (dto.username !== undefined) existing.username = dto.username.trim();
    if (dto.password !== undefined && !isMasked(dto.password) && dto.password.trim() !== '') {
      existing.password = this.safeEncrypt(dto.password.trim());
    }
    if (!existing.password) {
      const envPass = this.configService.get<string>('VEEAM_PASS', '');
      if (envPass) existing.password = this.safeEncrypt(envPass);
    }
    existing.updatedBy = updatedBy;
    await this.veeamIntegrationRepo.save(existing);
    return this.getVeeam();
  }

  async getVeeamConfigDecrypted(): Promise<{ username: string; password: string }> {
    const row = await this.veeamIntegrationRepo.findOne({ where: { id: 1 } });
    if (!row) return { username: this.configService.get('VEEAM_USER', ''), password: this.configService.get('VEEAM_PASS', '') };
    return { username: row.username ?? '', password: row.password ? decrypt(row.password, this.encryptKey) : '' };
  }

  async testVeeam(): Promise<{ ok: boolean; message: string }> {
    return { ok: true, message: 'Credenciales guardadas. Se verificarán al conectar con los servidores Veeam de clientes.' };
  }

  // ── JETBACKUP ──

  async getJetbackup(): Promise<JetbackupIntegrationConfigResponseDto> {
    const row = await this.jetbackupRepo.findOne({ where: { id: 1 } });
    if (!row) return { url: '', username: 'root', apiKey: MASK, updatedAt: null, updatedBy: null };
    return { url: row.url ?? '', username: row.username || 'root', apiKey: MASK, updatedAt: row.updatedAt, updatedBy: row.updatedBy };
  }

  async patchJetbackup(dto: PatchJetbackupIntegrationConfigDto, updatedBy: string): Promise<JetbackupIntegrationConfigResponseDto> {
    const existing = (await this.jetbackupRepo.findOne({ where: { id: 1 } })) ?? new JetbackupConfig();
    existing.id = 1;
    if (dto.url !== undefined) existing.url = dto.url.trim();
    if (dto.username !== undefined && dto.username.trim() !== '') existing.username = dto.username.trim();
    if (dto.apiKey !== undefined && !isMasked(dto.apiKey) && dto.apiKey.trim() !== '') {
      existing.apiKey = this.safeEncrypt(dto.apiKey.trim());
    }
    existing.updatedBy = updatedBy;
    await this.jetbackupRepo.save(existing);
    return this.getJetbackup();
  }

  async getJetbackupConfigDecrypted(): Promise<{ url: string; username: string; apiKey: string }> {
    const row = await this.jetbackupRepo.findOne({ where: { id: 1 } });
    if (!row) return { url: '', username: 'root', apiKey: '' };
    return {
      url: row.url ?? '',
      username: row.username || 'root',
      apiKey: row.apiKey ? decrypt(row.apiKey, this.encryptKey) : '',
    };
  }

  async testJetbackup(): Promise<{ ok: boolean; message: string }> {
    try {
      const cfg = await this.getJetbackupConfigDecrypted();
      if (!cfg.url) return { ok: false, message: 'Falta la URL del servidor WHM' };
      const { data } = await firstValueFrom(
        this.httpService.post(
          `${cfg.url.replace(/\/+$/, '')}/cgi/addons/jetbackup5/api.cgi`,
          { function: 'listBackupJobs' },
          { headers: { Authorization: `whm ${cfg.username}:${cfg.apiKey}` } },
        ),
      );
      if (data?.success === 1) return { ok: true, message: 'Conexión exitosa' };
      return { ok: false, message: data?.message || 'JetBackup rechazó la solicitud' };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  // ── ACRONIS ──

  async getAcronis(): Promise<AcronisIntegrationConfigResponseDto> {
    const row = await this.acronisRepo.findOne({ where: { id: 1 } });
    if (!row) return { baseUrl: '', clientId: MASK, clientSecret: MASK, updatedAt: null, updatedBy: null };
    return { baseUrl: row.baseUrl ?? '', clientId: MASK, clientSecret: MASK, updatedAt: row.updatedAt, updatedBy: row.updatedBy };
  }

  async patchAcronis(dto: PatchAcronisIntegrationConfigDto, updatedBy: string): Promise<AcronisIntegrationConfigResponseDto> {
    const existing = (await this.acronisRepo.findOne({ where: { id: 1 } })) ?? new AcronisConfig();
    existing.id = 1;
    if (dto.baseUrl !== undefined) existing.baseUrl = dto.baseUrl.trim().replace(/\/+$/, '');
    if (dto.clientId !== undefined && !isMasked(dto.clientId) && dto.clientId.trim() !== '') {
      existing.clientId = this.safeEncrypt(dto.clientId.trim());
    }
    if (dto.clientSecret !== undefined && !isMasked(dto.clientSecret) && dto.clientSecret.trim() !== '') {
      existing.clientSecret = this.safeEncrypt(dto.clientSecret.trim());
    }
    existing.updatedBy = updatedBy;
    await this.acronisRepo.save(existing);
    return this.getAcronis();
  }

  async getAcronisConfigDecrypted(): Promise<{ baseUrl: string; clientId: string; clientSecret: string }> {
    const row = await this.acronisRepo.findOne({ where: { id: 1 } });
    if (!row) return { baseUrl: '', clientId: '', clientSecret: '' };
    return {
      baseUrl: (row.baseUrl ?? '').replace(/\/+$/, ''),
      clientId: row.clientId ? decrypt(row.clientId, this.encryptKey) : '',
      clientSecret: row.clientSecret ? decrypt(row.clientSecret, this.encryptKey) : '',
    };
  }

  // ── UNIFI ──

  async getUnifi(): Promise<UnifiIntegrationConfigResponseDto> {
    const row = await this.unifiRepo.findOne({ where: { id: 1 } });
    return { apiKey: MASK, updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null };
  }

  async patchUnifi(dto: PatchUnifiIntegrationConfigDto, updatedBy: string): Promise<UnifiIntegrationConfigResponseDto> {
    const existing = (await this.unifiRepo.findOne({ where: { id: 1 } })) ?? new UnifiConfig();
    existing.id = 1;
    if (dto.apiKey !== undefined && !isMasked(dto.apiKey) && dto.apiKey.trim() !== '') {
      existing.apiKey = this.safeEncrypt(dto.apiKey.trim());
    }
    existing.updatedBy = updatedBy;
    await this.unifiRepo.save(existing);
    return this.getUnifi();
  }

  async getUnifiDecrypted(): Promise<{ apiKey: string }> {
    const row = await this.unifiRepo.findOne({ where: { id: 1 } });
    return { apiKey: row?.apiKey ? decrypt(row.apiKey, this.encryptKey) : '' };
  }

  async testUnifi(): Promise<{ ok: boolean; message: string }> {
    try {
      const { apiKey } = await this.getUnifiDecrypted();
      if (!apiKey) return { ok: false, message: 'Falta el API key de UniFi' };
      const res = await firstValueFrom(
        this.httpService.get('https://api.ui.com/ea/sites', {
          headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
          timeout: 10000,
        }),
      );
      const count = (res.data?.data ?? []).length;
      return { ok: true, message: `Conexión exitosa. ${count} sites encontrados.` };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  // ── UNIFI LOCAL (Network Application Server) ──

  async getUnifiLocal(): Promise<UnifiLocalIntegrationConfigResponseDto> {
    const row = await this.unifiLocalRepo.findOne({ where: { id: 1 } });
    return { url: row?.url ?? '', apiKey: MASK, updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null };
  }

  async patchUnifiLocal(dto: PatchUnifiLocalIntegrationConfigDto, updatedBy: string): Promise<UnifiLocalIntegrationConfigResponseDto> {
    const existing = (await this.unifiLocalRepo.findOne({ where: { id: 1 } })) ?? new UnifiLocalConfig();
    existing.id = 1;
    if (dto.url !== undefined) existing.url = dto.url.trim();
    if (dto.apiKey !== undefined && !isMasked(dto.apiKey) && dto.apiKey.trim() !== '') {
      existing.apiKey = this.safeEncrypt(dto.apiKey.trim());
    }
    existing.updatedBy = updatedBy;
    await this.unifiLocalRepo.save(existing);
    return this.getUnifiLocal();
  }

  async getUnifiLocalDecrypted(): Promise<{ url: string; apiKey: string }> {
    const row = await this.unifiLocalRepo.findOne({ where: { id: 1 } });
    return {
      url: row?.url ?? '',
      apiKey: row?.apiKey ? decrypt(row.apiKey, this.encryptKey) : '',
    };
  }

  async testUnifiLocal(): Promise<{ ok: boolean; message: string }> {
    try {
      const { url, apiKey } = await this.getUnifiLocalDecrypted();
      if (!url) return { ok: false, message: 'Falta la URL del servidor UniFi local' };
      if (!apiKey) return { ok: false, message: 'Falta el API key del servidor UniFi local' };
      const res = await firstValueFrom(
        this.httpService.get(`${url}/proxy/network/integration/v1/sites`, {
          headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
          params: { limit: '5' },
          timeout: 10000,
          httpsAgent: new https.Agent({ rejectUnauthorized: false }),
        }),
      );
      const count = res.data?.totalCount ?? (res.data?.data ?? []).length;
      return { ok: true, message: `Conexión exitosa. ${count} site(s) encontrados en el servidor local.` };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  }

  // Valida credenciales (token) y alcance (lectura de /tasks, que requiere un API client partner/MSP).
  async testAcronis(): Promise<{ ok: boolean; message: string }> {
    try {
      const { baseUrl, clientId, clientSecret } = await this.getAcronisConfigDecrypted();
      if (!baseUrl || !clientId || !clientSecret) {
        return { ok: false, message: 'Faltan la URL, el Client ID o el Client secret' };
      }
      const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      const tokenRes = await firstValueFrom(
        this.httpService.post(
          `${baseUrl}/api/2/idp/token`,
          new URLSearchParams({ grant_type: 'client_credentials' }),
          { headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' } },
        ),
      );
      const token = tokenRes.data?.access_token;
      if (!token) return { ok: false, message: 'Acronis no devolvió un access_token' };
      await firstValueFrom(
        this.httpService.get(`${baseUrl}/api/task_manager/v2/tasks`, {
          params: { limit: 1, state: 'completed' },
          headers: { Authorization: `Bearer ${token}` },
        }),
      );
      return { ok: true, message: 'Conexión exitosa' };
    } catch (err) {
      const e = err as { message?: string; response?: { status?: number } };
      const status = e.response?.status ? ` (HTTP ${e.response.status})` : '';
      return { ok: false, message: `${e.message ?? 'Error desconocido'}${status}` };
    }
  }
}
