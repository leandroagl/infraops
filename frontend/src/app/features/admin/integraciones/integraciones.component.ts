import { Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { concatMap, map } from 'rxjs';
import { FormBuilder, FormGroup } from '@angular/forms';
import {
  IntegrationConfigService, OdooConfigDto, InfraDocConfigDto, VmwareConfigDto, VeeamIntegrationConfigDto,
  JetbackupIntegrationConfigDto, AcronisIntegrationConfigDto, UnifiIntegrationConfigDto, UnifiLocalIntegrationConfigDto,
  PrtgIntegrationConfigDto,
} from '../../../core/services/integration-config.service';
import { SyncService } from '../../../core/services/sync.service';

import { initCard } from './integration-card-state';
import { ToastService } from '../../../shared/components/toast/toast.service';

const MASK = '••••••••';

@Component({
    selector: 'app-integraciones',
    templateUrl: './integraciones.component.html',
    styleUrl: './integraciones.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class IntegracionesComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  readonly MASK = MASK;

  odooForm: FormGroup;
  infradocForm: FormGroup;
  vmwareForm: FormGroup;
  veeamForm: FormGroup;
  jetbackupForm: FormGroup;
  acronisForm: FormGroup;
  unifiForm: FormGroup;
  unifiLocalForm: FormGroup;
  prtgForm: FormGroup;

  odoo      = initCard();
  infradoc  = initCard();
  vmware    = initCard();
  veeam     = initCard();
  jetbackup = initCard();
  acronis   = initCard();
  unifi     = initCard();
  unifiLocal = initCard();
  prtg       = initCard();

  syncing = false;

  showAcronisClientId     = false;
  showAcronisClientSecret = false;
  showOdooApiKey       = false;
  showInfradocApiKey   = false;
  showVmwarePassword   = false;
  showVeeamPassword    = false;
  showJetbackupApiKey  = false;
  showUnifiApiKey      = false;
  showUnifiLocalApiKey = false;
  showPrtgApiToken     = false;

  toggleOdooApiKey(): void      { this.showOdooApiKey      = !this.showOdooApiKey; }
  toggleInfradocApiKey(): void  { this.showInfradocApiKey  = !this.showInfradocApiKey; }
  toggleVmwarePassword(): void  { this.showVmwarePassword  = !this.showVmwarePassword; }
  toggleVeeamPassword(): void   { this.showVeeamPassword   = !this.showVeeamPassword; }
  toggleJetbackupApiKey(): void { this.showJetbackupApiKey = !this.showJetbackupApiKey; }
  toggleAcronisClientId(): void      { this.showAcronisClientId      = !this.showAcronisClientId; }
  toggleAcronisClientSecret(): void  { this.showAcronisClientSecret  = !this.showAcronisClientSecret; }
  toggleUnifiApiKey(): void      { this.showUnifiApiKey      = !this.showUnifiApiKey; }
  toggleUnifiLocalApiKey(): void { this.showUnifiLocalApiKey = !this.showUnifiLocalApiKey; }
  togglePrtgApiToken(): void     { this.showPrtgApiToken     = !this.showPrtgApiToken; }

  constructor(
    private readonly fb: FormBuilder,
    private readonly svc: IntegrationConfigService,
    private readonly toast: ToastService,
    private readonly syncService: SyncService,
  ) {
    this.odooForm     = this.fb.group({
      url: [''], db: [''], username: [''], apiKey: [MASK],
      helpdeskTeamId: [null], supportHelpdeskTeamId: [null],
    });
    this.infradocForm = this.fb.group({ url: [''], apiKey: [MASK], acceptSelfSigned: [true] });
    this.vmwareForm   = this.fb.group({ username: [''], password: [MASK] });
    this.veeamForm    = this.fb.group({ username: [''], password: [MASK] });
    this.jetbackupForm = this.fb.group({ url: [''], username: ['root'], apiKey: [MASK], acceptSelfSigned: [true] });
    this.acronisForm   = this.fb.group({ baseUrl: [''], clientId: [MASK], clientSecret: [MASK] });
    this.unifiForm     = this.fb.group({ apiKey: [MASK] });
    this.unifiLocalForm = this.fb.group({ url: [''], apiKey: [MASK] });
    this.prtgForm       = this.fb.group({ url: [''], apiToken: [MASK], acceptSelfSigned: [false] });
  }

  ngOnInit(): void {
    this.svc.getOdoo().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.odooForm.patchValue(d);
        this.odoo.loading           = false;
        this.odoo.updatedAt         = d.updatedAt;
        this.odoo.updatedBy         = d.updatedBy;
      },
    });
    this.svc.getInfraDoc().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.infradocForm.patchValue({ ...d, acceptSelfSigned: !d.rejectUnauthorized });
        this.infradoc.loading           = false;
        this.infradoc.updatedAt         = d.updatedAt;
        this.infradoc.updatedBy         = d.updatedBy;
      },
    });
    this.svc.getVmware().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.vmwareForm.patchValue(d);
        this.vmware.loading           = false;
        this.vmware.updatedAt         = d.updatedAt;
        this.vmware.updatedBy         = d.updatedBy;
      },
    });
    this.svc.getVeeam().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.veeamForm.patchValue(d);
        this.veeam.loading   = false;
        this.veeam.updatedAt = d.updatedAt;
        this.veeam.updatedBy = d.updatedBy;
      },
    });
    this.svc.getJetbackup().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.jetbackupForm.patchValue({ ...d, acceptSelfSigned: !d.rejectUnauthorized });
        this.jetbackup.loading   = false;
        this.jetbackup.updatedAt = d.updatedAt;
        this.jetbackup.updatedBy = d.updatedBy;
      },
    });
    this.svc.getAcronis().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.acronisForm.patchValue(d);
        this.acronis.loading   = false;
        this.acronis.updatedAt = d.updatedAt;
        this.acronis.updatedBy = d.updatedBy;
      },
    });
    this.svc.getUnifi().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d: UnifiIntegrationConfigDto) => {
        this.unifiForm.patchValue(d);
        this.unifi.loading   = false;
        this.unifi.updatedAt = d.updatedAt;
        this.unifi.updatedBy = d.updatedBy;
      },
    });
    this.svc.getUnifiLocal().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d: UnifiLocalIntegrationConfigDto) => {
        this.unifiLocalForm.patchValue(d);
        this.unifiLocal.loading   = false;
        this.unifiLocal.updatedAt = d.updatedAt;
        this.unifiLocal.updatedBy = d.updatedBy;
      },
    });
    this.svc.getPrtg().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d: PrtgIntegrationConfigDto) => {
        this.patchPrtgForm(d);
        this.prtg.loading   = false;
        this.prtg.updatedAt = d.updatedAt;
        this.prtg.updatedBy = d.updatedBy;
      },
    });
  }

  /** Fuerza el sync que el backend ya corre solo cada 4h:
   * clientes desde InfraDoc y luego emparejamiento con partners de Odoo por CUIT. */
  syncNow(): void {
    this.syncing = true;
    let failedStep: 'clients' | 'odoo' = 'clients';
    this.syncService.syncClients().pipe(
      concatMap(clients => {
        failedStep = 'odoo';
        return this.syncService.syncOdooPartners().pipe(map(odoo => ({ clients, odoo })));
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ clients, odoo }) => {
        this.syncing = false;
        this.toast.ok(
          `Clientes: ${clients.created} creados · ${clients.updated} actualizados · ${clients.archived} archivados`
            + ` — Odoo: ${odoo.matched}/${odoo.total} emparejados`,
        );
      },
      error: (e: { error?: { message?: string } }) => {
        this.syncing = false;
        const fallback = failedStep === 'clients'
          ? 'Error al sincronizar clientes desde InfraDoc'
          : 'Error al sincronizar partners de Odoo';
        this.toast.error(e?.error?.message ?? fallback);
      },
    });
  }

  buildOdooPatchDto(): Partial<OdooConfigDto> {
    const v = this.odooForm.value as { url: string; db: string; username: string; apiKey: string; helpdeskTeamId: number | null; supportHelpdeskTeamId: number | null };
    const dto: Partial<OdooConfigDto> = { url: v.url, db: v.db, username: v.username };
    if (v.apiKey && v.apiKey !== MASK) dto.apiKey = v.apiKey;
    if (v.helpdeskTeamId != null) dto.helpdeskTeamId = v.helpdeskTeamId;
    if (v.supportHelpdeskTeamId != null) dto.supportHelpdeskTeamId = v.supportHelpdeskTeamId;
    return dto;
  }

  buildInfraDocPatchDto(): Partial<InfraDocConfigDto> {
    const v = this.infradocForm.value as { url: string; apiKey: string; acceptSelfSigned: boolean };
    const dto: Partial<InfraDocConfigDto> = { url: v.url, rejectUnauthorized: !v.acceptSelfSigned };
    if (v.apiKey && v.apiKey !== MASK) dto.apiKey = v.apiKey;
    return dto;
  }

  buildVmwarePatchDto(): Partial<VmwareConfigDto> {
    const v = this.vmwareForm.value as { username: string; password: string };
    const dto: Partial<VmwareConfigDto> = { username: v.username };
    if (v.password && v.password !== MASK) dto.password = v.password;
    return dto;
  }

  saveOdoo(): void {
    this.odoo.saving = true;
    this.svc.patchOdoo(this.buildOdooPatchDto()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.odooForm.patchValue(d);
        this.odoo.saving            = false;
        this.odoo.updatedAt         = d.updatedAt;
        this.odoo.updatedBy         = d.updatedBy;
        this.toast.ok('Configuración de Odoo guardada');
      },
      error: (e: { error?: { message?: string } }) => {
        this.odoo.saving = false;
        this.toast.error(e?.error?.message ?? 'Error al guardar configuración de Odoo');
      },
    });
  }

  testOdoo(): void {
    this.odoo.testing = true;
    this.svc.testOdoo().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.odoo.testing           = false;
        this.odoo.connectionStatus  = r.ok ? 'ok' : 'error';
        this.odoo.connectionMessage = r.message;
        (r.ok ? this.toast.ok(r.message) : this.toast.error(r.message));
      },
      error: (e: { error?: { message?: string } }) => {
        this.odoo.testing           = false;
        this.odoo.connectionStatus  = 'error';
        this.odoo.connectionMessage = e?.error?.message ?? 'Error de conexión';
        this.toast.error(this.odoo.connectionMessage);
      },
    });
  }

  saveInfraDoc(): void {
    this.infradoc.saving = true;
    this.svc.patchInfraDoc(this.buildInfraDocPatchDto()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.infradocForm.patchValue({ ...d, acceptSelfSigned: !d.rejectUnauthorized });
        this.infradoc.saving            = false;
        this.infradoc.updatedAt         = d.updatedAt;
        this.infradoc.updatedBy         = d.updatedBy;
        this.toast.ok('Configuración de InfraDoc guardada');
      },
      error: (e: { error?: { message?: string } }) => {
        this.infradoc.saving = false;
        this.toast.error(e?.error?.message ?? 'Error al guardar configuración de InfraDoc');
      },
    });
  }

  testInfraDoc(): void {
    this.infradoc.testing = true;
    this.svc.testInfraDoc().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.infradoc.testing           = false;
        this.infradoc.connectionStatus  = r.ok ? 'ok' : 'error';
        this.infradoc.connectionMessage = r.message;
        (r.ok ? this.toast.ok(r.message) : this.toast.error(r.message));
      },
      error: (e: { error?: { message?: string } }) => {
        this.infradoc.testing           = false;
        this.infradoc.connectionStatus  = 'error';
        this.infradoc.connectionMessage = e?.error?.message ?? 'Error de conexión';
        this.toast.error(this.infradoc.connectionMessage);
      },
    });
  }

  saveVmware(): void {
    this.vmware.saving = true;
    this.svc.patchVmware(this.buildVmwarePatchDto()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.vmwareForm.patchValue(d);
        this.vmware.saving            = false;
        this.vmware.updatedAt         = d.updatedAt;
        this.vmware.updatedBy         = d.updatedBy;
        this.toast.ok('Configuración de VMware guardada');
      },
      error: (e: { error?: { message?: string } }) => {
        this.vmware.saving = false;
        this.toast.error(e?.error?.message ?? 'Error al guardar configuración de VMware');
      },
    });
  }

  testVmware(): void {
    this.vmware.testing = true;
    this.svc.testVmware().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.vmware.testing           = false;
        this.vmware.connectionStatus  = r.ok ? 'ok' : 'error';
        this.vmware.connectionMessage = r.message;
        (r.ok ? this.toast.ok(r.message) : this.toast.error(r.message));
      },
      error: () => {
        this.vmware.testing          = false;
        this.vmware.connectionStatus = 'error';
        this.toast.error('Error al probar VMware');
      },
    });
  }

  buildVeeamPatchDto(): Partial<VeeamIntegrationConfigDto> {
    const v = this.veeamForm.value as { username: string; password: string };
    const dto: Partial<VeeamIntegrationConfigDto> = { username: v.username };
    if (v.password && v.password !== MASK) dto.password = v.password;
    return dto;
  }

  saveVeeam(): void {
    this.veeam.saving = true;
    this.svc.patchVeeam(this.buildVeeamPatchDto()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.veeamForm.patchValue(d);
        this.veeam.saving    = false;
        this.veeam.updatedAt = d.updatedAt;
        this.veeam.updatedBy = d.updatedBy;
        this.toast.ok('Configuración de Veeam guardada');
      },
      error: (e: { error?: { message?: string } }) => {
        this.veeam.saving = false;
        this.toast.error(e?.error?.message ?? 'Error al guardar configuración de Veeam');
      },
    });
  }

  testVeeam(): void {
    this.veeam.testing = true;
    this.svc.testVeeam().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.veeam.testing           = false;
        this.veeam.connectionStatus  = r.ok ? 'ok' : 'error';
        this.veeam.connectionMessage = r.message;
        (r.ok ? this.toast.ok(r.message) : this.toast.error(r.message));
      },
      error: () => {
        this.veeam.testing          = false;
        this.veeam.connectionStatus = 'error';
        this.toast.error('Error al probar Veeam');
      },
    });
  }

  buildJetbackupPatchDto(): Partial<JetbackupIntegrationConfigDto> {
    const v = this.jetbackupForm.value as { url: string; username: string; apiKey: string; acceptSelfSigned: boolean };
    const dto: Partial<JetbackupIntegrationConfigDto> = { url: v.url, username: v.username, rejectUnauthorized: !v.acceptSelfSigned };
    if (v.apiKey && v.apiKey !== MASK) dto.apiKey = v.apiKey;
    return dto;
  }

  saveJetbackup(): void {
    this.jetbackup.saving = true;
    this.svc.patchJetbackup(this.buildJetbackupPatchDto()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.jetbackupForm.patchValue({ ...d, acceptSelfSigned: !d.rejectUnauthorized });
        this.jetbackup.saving    = false;
        this.jetbackup.updatedAt = d.updatedAt;
        this.jetbackup.updatedBy = d.updatedBy;
        this.toast.ok('Configuración de JetBackup guardada');
      },
      error: (e: { error?: { message?: string } }) => {
        this.jetbackup.saving = false;
        this.toast.error(e?.error?.message ?? 'Error al guardar configuración de JetBackup');
      },
    });
  }

  testJetbackup(): void {
    this.jetbackup.testing = true;
    this.svc.testJetbackup().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.jetbackup.testing           = false;
        this.jetbackup.connectionStatus  = r.ok ? 'ok' : 'error';
        this.jetbackup.connectionMessage = r.message;
        (r.ok ? this.toast.ok(r.message) : this.toast.error(r.message));
      },
      error: (e: { error?: { message?: string } }) => {
        this.jetbackup.testing           = false;
        this.jetbackup.connectionStatus  = 'error';
        this.jetbackup.connectionMessage = e?.error?.message ?? 'Error de conexión';
        this.toast.error(this.jetbackup.connectionMessage);
      },
    });
  }

  buildAcronisPatchDto(): Partial<AcronisIntegrationConfigDto> {
    const v = this.acronisForm.value as { baseUrl: string; clientId: string; clientSecret: string };
    const dto: Partial<AcronisIntegrationConfigDto> = { baseUrl: v.baseUrl };
    if (v.clientId && v.clientId !== MASK) dto.clientId = v.clientId;
    if (v.clientSecret && v.clientSecret !== MASK) dto.clientSecret = v.clientSecret;
    return dto;
  }

  saveAcronis(): void {
    this.acronis.saving = true;
    this.svc.patchAcronis(this.buildAcronisPatchDto()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d) => {
        this.acronisForm.patchValue(d);
        this.acronis.saving    = false;
        this.acronis.updatedAt = d.updatedAt;
        this.acronis.updatedBy = d.updatedBy;
        this.toast.ok('Configuración de Acronis guardada');
      },
      error: (e: { error?: { message?: string } }) => {
        this.acronis.saving = false;
        this.toast.error(e?.error?.message ?? 'Error al guardar configuración de Acronis');
      },
    });
  }

  testAcronis(): void {
    this.acronis.testing = true;
    this.svc.testAcronis().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.acronis.testing           = false;
        this.acronis.connectionStatus  = r.ok ? 'ok' : 'error';
        this.acronis.connectionMessage = r.message;
        (r.ok ? this.toast.ok(r.message) : this.toast.error(r.message));
      },
      error: (e: { error?: { message?: string } }) => {
        this.acronis.testing           = false;
        this.acronis.connectionStatus  = 'error';
        this.acronis.connectionMessage = e?.error?.message ?? 'Error de conexión';
        this.toast.error(this.acronis.connectionMessage);
      },
    });
  }

  buildUnifiPatchDto(): Partial<UnifiIntegrationConfigDto> {
    const v = this.unifiForm.value as { apiKey: string };
    const dto: Partial<UnifiIntegrationConfigDto> = {};
    if (v.apiKey && v.apiKey !== MASK) dto.apiKey = v.apiKey;
    return dto;
  }

  saveUnifi(): void {
    this.unifi.saving = true;
    this.svc.patchUnifi(this.buildUnifiPatchDto()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d: UnifiIntegrationConfigDto) => {
        this.unifiForm.patchValue(d);
        this.unifi.saving    = false;
        this.unifi.updatedAt = d.updatedAt;
        this.unifi.updatedBy = d.updatedBy;
        this.toast.ok('Configuración de UniFi guardada');
      },
      error: (e: { error?: { message?: string } }) => {
        this.unifi.saving = false;
        this.toast.error(e?.error?.message ?? 'Error al guardar configuración de UniFi');
      },
    });
  }

  testUnifi(): void {
    this.unifi.testing = true;
    this.svc.testUnifi().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.unifi.testing           = false;
        this.unifi.connectionStatus  = r.ok ? 'ok' : 'error';
        this.unifi.connectionMessage = r.message;
        (r.ok ? this.toast.ok(r.message) : this.toast.error(r.message));
      },
      error: (e: { error?: { message?: string } }) => {
        this.unifi.testing           = false;
        this.unifi.connectionStatus  = 'error';
        this.unifi.connectionMessage = e?.error?.message ?? 'Error de conexión';
        this.toast.error(this.unifi.connectionMessage);
      },
    });
  }

  buildUnifiLocalPatchDto(): Partial<UnifiLocalIntegrationConfigDto> {
    const v = this.unifiLocalForm.value as { url: string; apiKey: string };
    const dto: Partial<UnifiLocalIntegrationConfigDto> = { url: v.url };
    if (v.apiKey && v.apiKey !== MASK) dto.apiKey = v.apiKey;
    return dto;
  }

  saveUnifiLocal(): void {
    this.unifiLocal.saving = true;
    this.svc.patchUnifiLocal(this.buildUnifiLocalPatchDto()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d: UnifiLocalIntegrationConfigDto) => {
        this.unifiLocalForm.patchValue(d);
        this.unifiLocal.saving    = false;
        this.unifiLocal.updatedAt = d.updatedAt;
        this.unifiLocal.updatedBy = d.updatedBy;
        this.toast.ok('Configuración de servidor UniFi local guardada');
      },
      error: (e: { error?: { message?: string } }) => {
        this.unifiLocal.saving = false;
        this.toast.error(e?.error?.message ?? 'Error al guardar configuración del servidor UniFi local');
      },
    });
  }

  testUnifiLocal(): void {
    this.unifiLocal.testing = true;
    this.svc.testUnifiLocal().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.unifiLocal.testing           = false;
        this.unifiLocal.connectionStatus  = r.ok ? 'ok' : 'error';
        this.unifiLocal.connectionMessage = r.message;
        (r.ok ? this.toast.ok(r.message) : this.toast.error(r.message));
      },
      error: (e: { error?: { message?: string } }) => {
        this.unifiLocal.testing           = false;
        this.unifiLocal.connectionStatus  = 'error';
        this.unifiLocal.connectionMessage = e?.error?.message ?? 'Error de conexión';
        this.toast.error(this.unifiLocal.connectionMessage);
      },
    });
  }

  /** "Aceptar certificado autofirmado" es el inverso de rejectUnauthorized. */
  private patchPrtgForm(d: PrtgIntegrationConfigDto): void {
    this.prtgForm.patchValue({ url: d.url, apiToken: d.apiToken, acceptSelfSigned: !d.rejectUnauthorized });
  }

  buildPrtgPatchDto(): Partial<PrtgIntegrationConfigDto> {
    const v = this.prtgForm.value as { url: string; apiToken: string; acceptSelfSigned: boolean };
    const dto: Partial<PrtgIntegrationConfigDto> = { url: v.url, rejectUnauthorized: !v.acceptSelfSigned };
    if (v.apiToken && v.apiToken !== MASK) dto.apiToken = v.apiToken;
    return dto;
  }

  savePrtg(): void {
    this.prtg.saving = true;
    this.svc.patchPrtg(this.buildPrtgPatchDto()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (d: PrtgIntegrationConfigDto) => {
        this.patchPrtgForm(d);
        this.prtg.saving    = false;
        this.prtg.updatedAt = d.updatedAt;
        this.prtg.updatedBy = d.updatedBy;
        this.toast.ok('Configuración de PRTG guardada');
      },
      error: (e: { error?: { message?: string } }) => {
        this.prtg.saving = false;
        this.toast.error(e?.error?.message ?? 'Error al guardar configuración de PRTG');
      },
    });
  }

  testPrtg(): void {
    this.prtg.testing = true;
    this.svc.testPrtg().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (r) => {
        this.prtg.testing           = false;
        this.prtg.connectionStatus  = r.ok ? 'ok' : 'error';
        this.prtg.connectionMessage = r.message;
        (r.ok ? this.toast.ok(r.message) : this.toast.error(r.message));
      },
      error: (e: { error?: { message?: string } }) => {
        this.prtg.testing           = false;
        this.prtg.connectionStatus  = 'error';
        this.prtg.connectionMessage = e?.error?.message ?? 'Error de conexión';
        this.toast.error(this.prtg.connectionMessage);
      },
    });
  }
}
