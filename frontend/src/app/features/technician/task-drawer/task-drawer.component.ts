import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  ChangeDetectionStrategy
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, Subscription, catchError, map, of, switchMap, take, tap, throwError, timeout } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { MatSelect } from '@angular/material/select';
import { Task, TaskStatus, TaskType, UpdateTaskStatusPayload } from '../../../core/models/task.models';
import { UserRole } from '../../../core/models/auth.models';
import { ClientInfrastructure, SecurityLicense, UpsAsset } from '../../../core/models/infradoc.models';
import { Technician } from '../../../core/models/technician.models';
import { ExpirationDetail } from '../../../core/models/notification.models';
import { CardState } from '../../../shared/components/card-shell/card-shell.component';
import { NotificationsService } from '../../../core/services/notifications.service';
import {
  AvControlPayload,
  MaintenancePayload,
  UpsControlPayload,
  VeeamBackupPayload,
  WindowsDomainPayload,
} from '../../../core/models/maintenance-log.models';
import { InfradocService } from '../../../core/services/infradoc.service';
import {
  MaintenanceLog,
  MaintenanceLogsService,
} from '../../../core/services/maintenance-logs.service';
import { TasksService } from '../../../core/services/tasks.service';
import { MaintenanceDeviationsService } from '../../../core/services/maintenance-deviations.service';
import { DeviationRulesService } from '../../../core/services/deviation-rules.service';
import { AvailableDeviationSignal } from '../../../core/models/deviation-rule.models';
import { MaintenanceDeviationDto, MaintenanceDeviationStatus } from '../../../core/models/maintenance-deviation.models';
import { MaintenanceFormComponent } from './maintenance-form/maintenance-form.component';
import { QnapFormComponent } from './qnap-form/qnap-form.component';
import { VeeamFormComponent } from './veeam-form/veeam-form.component';
import { VeeamControlService } from '../../../core/services/veeam-control.service';
import { VeeamControl } from '../../../core/models/veeam-control.models';
import { AvControlFormComponent } from './av-control-form/av-control-form.component';
import { UpsControlFormComponent } from './ups-control-form/ups-control-form.component';
import { ServerHostFormComponent } from './server-host-form/server-host-form.component';
import { RouterFormComponent } from './router-form/router-form.component';
import {
  ConfirmCloseDialogComponent,
  ConfirmCloseDialogData,
  ConfirmCloseDialogResult,
} from './confirm-close-dialog/confirm-close-dialog.component';
import { TaskConfigService } from '../../../core/services/task-config.service';
import { TaskTypeConfigDto } from '../../../core/models/task.models';
import { statusLabel, statusBadge, typeLabel, typeBadge, expirationTypeLabel } from '../../../shared/utils/task-labels';
import { daysUntilCycleClose, urgencyLabel, urgencyClass, daysUntilLabel, daysUntilLevel } from '../../../shared/utils/urgency';
import { DocCheckSource, docGapGroups, docGapTotal } from '../../../shared/utils/doc-gaps';
import { formatOdooTicketId } from '../../../shared/utils/odoo';
import { OdooUrlService } from '../../../core/services/odoo-url.service';
import { ToastService } from '../../../shared/components/toast/toast.service';

/** Tope de espera de la relectura (Veeam es el más lento): después se cierra con la primera lectura. */
const DOC_REFRESH_TIMEOUT_MS = 20_000;

@Component({
    selector: 'app-task-drawer',
    templateUrl: './task-drawer.component.html',
    styleUrl: './task-drawer.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class TaskDrawerComponent implements OnChanges, OnDestroy {
  @Input() task!: Task;
  @Input() userRole: UserRole = 'TECHNICIAN';
  @Input() cycleClosed = false;
  @Input() technicians: Technician[] = [];

  @Output() taskCompleted = new EventEmitter<void>();
  @Output() taskNotDone = new EventEmitter<void>();
  @Output() taskStatusChanged = new EventEmitter<TaskStatus>();
  @Output() drawerClosed = new EventEmitter<void>();
  @Output() technicianAssigned = new EventEmitter<Task>();
  @Output() deviationsChanged = new EventEmitter<MaintenanceDeviationDto[]>();

  @ViewChild(MaintenanceFormComponent) maintenanceForm?: MaintenanceFormComponent;
  @ViewChild('techSelect') techSelect?: MatSelect;
  @ViewChild(QnapFormComponent) qnapForm?: QnapFormComponent;
  @ViewChild(VeeamFormComponent) veeamForm?: VeeamFormComponent;
  @ViewChild(AvControlFormComponent) avControlForm?: AvControlFormComponent;
  @ViewChild(UpsControlFormComponent) upsControlForm?: UpsControlFormComponent;
  @ViewChild(ServerHostFormComponent) serverHostForm?: ServerHostFormComponent;
  @ViewChild(RouterFormComponent) routerForm?: RouterFormComponent;

  infrastructure: ClientInfrastructure | null = null;
  savedPayload: MaintenancePayload | null = null;
  veeamVms: { name: string; os: string }[] = [];
  veeamControl: VeeamControl | null = null;
  loadingVeeamControl = false;
  private veeamControlSub: Subscription | null = null;
  securityLicenses: SecurityLicense[] = [];
  loadingLicenses = false;
  upsAssets: UpsAsset[] = [];
  loadingUpsAssets = false;
  loadingInfra = false;
  infraError = '';
  confirmError = '';
  saveProgressMsg = '';
  saveProgressError = '';
  completing = false;
  /** Releyendo la ficha de InfraDoc antes de confirmar el cierre. */
  refreshingDoc = false;
  private refreshSub: Subscription | null = null;
  private docGapStart: number | null = null;
  taskConfig: TaskTypeConfigDto | null = null;
  expirationDetail: ExpirationDetail | null = null;
  loadingExpirationDetail = false;
  expirationDetailError = false;
  pendingDeviations: MaintenanceDeviationDto[] = [];
  resolvedDeviations: MaintenanceDeviationDto[] = [];
  processingDeviationIds = new Set<string>();
  private deviationSignals: AvailableDeviationSignal[] = [];

  private pendingPayload: MaintenancePayload | null = null;
  private _currentStatus = '';
  private _technicianOverride: { technicianId: string | null; technician: Task['technician'] } | null = null;

  constructor(
    private infradocService: InfradocService,
    private logsService: MaintenanceLogsService,
    private tasksService: TasksService,
    private dialog: MatDialog,
    private taskConfigService: TaskConfigService,
    private odooUrl: OdooUrlService,
    private notificationsService?: NotificationsService,
    private maintenanceDeviationsService?: MaintenanceDeviationsService,
    private deviationRulesService?: DeviationRulesService,
    private toast?: ToastService,
    private veeamControlService?: VeeamControlService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['task'] && this.task) {
      this._currentStatus = this.task.status;
      this._technicianOverride = null;
      this.cancelDocRefresh();
      this.docGapStart = this.task.docGapStart ?? null;
      this.loadInfrastructure();
      this.loadDeviations();

      if (this.task.type === 'EXPIRATION_CONTROL') {
        // El tiempo predefinido de esta tarea viene por tipo de vencimiento
        // (config de Vencimientos por tipo), no de task_config — se resuelve en loadExpirationDetail.
        this.loadExpirationDetail();
      } else {
        this.expirationDetail = null;
        this.taskConfigService.getAll().subscribe(configs => {
          this.taskConfig = configs.find(c => c.taskType === this.task.type) ?? null;
        });
      }
    }
  }

  ngOnDestroy(): void {
    this.cancelDocRefresh();
  }

  private get effectiveStatus(): string {
    return this._currentStatus || this.task.status;
  }

  // ── Asignación de técnico ────────────────────────────────────────────────────

  get effectiveTechnicianId(): string | null {
    return this._technicianOverride ? this._technicianOverride.technicianId : this.task.technicianId;
  }

  get isUnassigned(): boolean {
    return this.effectiveTechnicianId == null;
  }

  get currentTechnician(): Technician | null {
    if (!this.effectiveTechnicianId) return null;
    return this.technicians.find(t => t.id === this.effectiveTechnicianId) ?? null;
  }

  assignTechnician(technicianId: string): void {
    this.tasksService.assignTechnician(this.task.id, technicianId).subscribe({
      next: updated => {
        this._technicianOverride = { technicianId: updated.technicianId, technician: updated.technician };
        this.technicianAssigned.emit({ ...this.task, technicianId: updated.technicianId, technician: updated.technician });
      },
      error: (err: HttpErrorResponse) => {
        // El select ya muestra la opción elegida: lo devolvemos al técnico real.
        if (this.techSelect) this.techSelect.value = this.effectiveTechnicianId;
        this.toast?.error(err.error?.message ?? 'No se pudo reasignar la tarea.');
      },
    });
  }

  // ── Detalle de vencimiento (EXPIRATION_CONTROL) ─────────────────────────────

  loadExpirationDetail(): void {
    this.expirationDetail = null;
    this.taskConfig = null;
    this.loadingExpirationDetail = true;
    this.expirationDetailError = false;
    this.notificationsService?.getExpirationByTaskId(this.task.id).subscribe({
      next: detail => {
        this.expirationDetail = detail;
        this.taskConfig = detail ? {
          taskType: 'EXPIRATION_CONTROL',
          defaultTimeMinutes: detail.defaultTimeMinutes,
          odooTagIds: [],
          odooTagNames: [],
          ticketDescription: null,
          timesheetDescription: null,
          ondraOwnedHosts: [],
          updatedAt: '',
        } : null;
        this.loadingExpirationDetail = false;
      },
      error: () => {
        this.loadingExpirationDetail = false;
        this.expirationDetailError = true;
      },
    });
  }

  private loadVeeamControl(): void {
    if (!this.veeamControlService) return;
    this.loadingVeeamControl = true;
    this.veeamControlSub = this.veeamControlService.get(this.task.id).subscribe({
      next: (control) => {
        this.veeamControl = control;
        this.loadingVeeamControl = false;
      },
      error: () => {
        // Sin control el form queda en modo manual con las VMs de InfraDoc.
        this.loadingVeeamControl = false;
      },
    });
  }

  loadInfrastructure(): void {
    this.infrastructure = null;
    this.savedPayload = null;
    this.veeamVms = [];
    // Una lectura de Veeam de la tarea anterior no debe tocar esta.
    this.veeamControlSub?.unsubscribe();
    this.veeamControlSub = null;
    this.veeamControl = null;
    this.loadingVeeamControl = false;
    this.securityLicenses = [];
    this.upsAssets = [];
    this.infraError = '';
    this.loadingInfra = true;

    if (this.task.type === 'AV_CONTROL') {
      this.loadSecurityLicenses();
    }

    if (this.task.type === 'UPS_CONTROL') {
      this.loadUpsAssets();
    }

    // Tarea cerrada: se muestra lo guardado en el log, sin leer Veeam.
    if (this.task.type === 'VEEAM_BACKUP' && this.isActiveTask) {
      this.loadVeeamControl();
    }

    this.infradocService.getClientInfrastructure(this.task.clientId).pipe(
      switchMap(infra =>
        this.logsService.get(this.task.id).pipe(
          map(log => ({ infra, savedPayload: log.payload })),
          catchError((err: HttpErrorResponse) =>
            err.status === 404
              ? of({ infra, savedPayload: null })
              : throwError(() => err)
          )
        )
      )
    ).subscribe({
      next: ({ infra, savedPayload }) => {
        this.infrastructure = infra;
        this.savedPayload = savedPayload;
        this.veeamVms = [
          ...infra.windowsVMs,
          ...infra.domainControllers,
          ...infra.linuxVMs,
        ].map(v => ({ name: v.name, os: v.os ?? '—' }));
        this.loadingInfra = false;
      },
      error: () => {
        this.infraError = 'No se pudo cargar la infraestructura del cliente.';
        this.loadingInfra = false;
      },
    });
  }

  // Licencias de seguridad del cliente (AV_CONTROL) — en vivo desde InfraDoc, sin cachear.
  private loadSecurityLicenses(): void {
    this.securityLicenses = [];
    this.loadingLicenses = true;
    this.infradocService.getSecurityLicenses(this.task.clientId).subscribe({
      next: licenses => { this.securityLicenses = licenses; this.loadingLicenses = false; },
      error: () => { this.securityLicenses = []; this.loadingLicenses = false; },
    });
  }

  // Assets UPS del cliente (UPS_CONTROL) — en vivo desde InfraDoc, sin cachear.
  private loadUpsAssets(): void {
    this.upsAssets = [];
    this.loadingUpsAssets = true;
    this.infradocService.getUpsAssets(this.task.clientId).subscribe({
      next: units => { this.upsAssets = units; this.loadingUpsAssets = false; },
      error: () => { this.upsAssets = []; this.loadingUpsAssets = false; },
    });
  }

  // ── Desvíos detectados ───────────────────────────────────────────────────────

  private loadDeviations(): void {
    this.pendingDeviations = [];
    this.resolvedDeviations = [];
    this.maintenanceDeviationsService?.getByTaskId(this.task.id).subscribe({
      next: deviations => {
        this.pendingDeviations = deviations.filter(d => d.status === 'PENDING');
        this.resolvedDeviations = deviations.filter(d => d.status !== 'PENDING');
        this.deviationsChanged.emit(deviations);
      },
      error: () => { this.pendingDeviations = []; this.resolvedDeviations = []; },
    });

    if (this.deviationSignals.length === 0) {
      this.deviationRulesService?.getAvailableSignals().subscribe({
        next: signals => { this.deviationSignals = signals; },
      });
    }
  }

  deviationStatusLabel(deviation: MaintenanceDeviationDto): string {
    return deviation.status === 'CONFIRMED'
      ? `Ticket #${deviation.odooTicketId} creado`
      : 'Descartado';
  }

  /** Link al ticket de Odoo del desvío confirmado; null si no hay ticket o falta la URL base. */
  deviationTicketUrl(deviation: MaintenanceDeviationDto): string | null {
    if (deviation.status !== 'CONFIRMED' || deviation.odooTicketId == null) return null;
    return this.odooUrl.ticketUrl(deviation.odooTicketId) || null;
  }

  deviationSignalLabel(deviation: MaintenanceDeviationDto): string {
    const signal = this.deviationSignals.find(
      s => s.taskType === deviation.taskType && s.key === deviation.signalKey,
    );
    return signal?.label ?? deviation.signalKey;
  }

  deviationValueDisplay(deviation: MaintenanceDeviationDto): string {
    if (deviation.detectedValueBoolean !== null) return deviation.detectedValueBoolean ? 'Sí' : 'No';
    return deviation.detectedValueNumber !== null ? String(deviation.detectedValueNumber) : '—';
  }

  isProcessingDeviation(deviation: MaintenanceDeviationDto): boolean {
    return this.processingDeviationIds.has(deviation.id);
  }

  confirmDeviation(deviation: MaintenanceDeviationDto): void {
    this.runDeviationAction(
      deviation,
      'CONFIRMED',
      updated => {
        const ticketId = updated.odooTicketId;
        this.toast?.ok(
          `Ticket creado — ${this.deviationSignalLabel(deviation)}`,
          ticketId == null ? undefined : { label: formatOdooTicketId(ticketId), url: this.odooUrl.ticketUrl(ticketId) },
        );
      },
      'No se pudo crear el ticket. Intentá de nuevo.',
    );
  }

  dismissDeviation(deviation: MaintenanceDeviationDto): void {
    this.runDeviationAction(deviation, 'DISMISSED', () => {}, 'No se pudo descartar el desvío. Intentá de nuevo.');
  }

  private runDeviationAction(
    deviation: MaintenanceDeviationDto,
    status: MaintenanceDeviationStatus,
    onSuccess: (updated: MaintenanceDeviationDto) => void,
    errorMessage: string,
  ): void {
    this.processingDeviationIds.add(deviation.id);
    this.maintenanceDeviationsService?.updateStatus(deviation.id, status).subscribe({
      next: updated => {
        this.processingDeviationIds.delete(deviation.id);
        this.pendingDeviations = this.pendingDeviations.filter(d => d.id !== deviation.id);
        this.resolvedDeviations = [updated, ...this.resolvedDeviations];
        this.deviationsChanged.emit([...this.pendingDeviations, ...this.resolvedDeviations]);
        onSuccess(updated);
      },
      error: (err: HttpErrorResponse) => {
        this.processingDeviationIds.delete(deviation.id);
        this.toast?.error(err.error?.message ?? errorMessage);
      },
    });
  }

  // ── Urgency helpers ─────────────────────────────────────────────────────────

  daysUntilCycleClose(): number      { return daysUntilCycleClose(); }
  urgencyLabel(days: number): string { return urgencyLabel(days); }
  urgencyClass(days: number): string { return urgencyClass(days); }

  slaLabel(days: number): string { return `SLA ${daysUntilLabel(days)}`; }
  slaClass(days: number): string { return `urg-${daysUntilLevel(days)}`; }

  /** Color de la card del vencimiento: vencido/hoy → crit, por vencer → warn, ítem no vigente → err. */
  get expirationCardState(): CardState {
    const d = this.expirationDetail;
    if (!d?.itemName || d.daysUntil == null) return 'err';
    return d.daysUntil <= 0 ? 'crit' : 'warn';
  }

  // ── Icon style ──────────────────────────────────────────────────────────────

  drawerIconStyle(): { background: string; borderColor: string; color: string } {
    if (this.task.type === 'TERMINAL_MAINTENANCE' || this.task.type === 'SITE_VISIT') {
      return { background: 'var(--purple-bg)', borderColor: 'var(--purple-bd)', color: 'var(--purple)' };
    }
    return { background: 'var(--srv-bg)', borderColor: 'var(--srv-bd)', color: 'var(--srv)' };
  }

  // ── Issue detection ─────────────────────────────────────────────────────────

  detectIssues(payload: MaintenancePayload): {
    dcdiagErrors: string[];
    veeamMissing: boolean;
    emptyFields: string[];
  } {
    if (payload.type === 'WINDOWS_DOMAIN_MAINTENANCE') {
      const srv = payload as WindowsDomainPayload;
      const dcdiagErrors: string[] = (srv.windows.domainControllers ?? [])
        .flatMap(dc => dc.warnings ?? [])
        .filter(w => w.toUpperCase().startsWith('ERROR'));
      return { dcdiagErrors, veeamMissing: false, emptyFields: [] };
    }

    return { dcdiagErrors: [], veeamMissing: false, emptyFields: [] };
  }

  // ── Getters ─────────────────────────────────────────────────────────────────

  get hasInfra(): boolean {
    if (!this.infrastructure) return false;
    const { esxiHosts, windowsVMs, nas, routers } = this.infrastructure;
    return esxiHosts.length + windowsVMs.length + nas.length + routers.length > 0;
  }

  get isActiveTask(): boolean {
    return this.task.status !== 'DONE'
      && this.task.status !== 'ESCALATED'
      && this.task.status !== 'NOT_DONE';
  }

  get canExecute(): boolean {
    return !this.cycleClosed
      && (this.userRole === 'TECHNICIAN' || this.userRole === 'TL' || this.userRole === 'ADMIN');
  }

  get canMarkNotDone(): boolean {
    return !this.cycleClosed
      && this.isActiveTask
      && (this.userRole === 'ADMIN' || this.userRole === 'TL');
  }

  get isConfigMissing(): boolean {
    if (this.task.type === 'EXPIRATION_CONTROL') {
      // El tagging de Odoo ya se resolvió al crear el ticket (config de Vencimientos por tipo) —
      // acá solo hace falta el tiempo estimado para el timesheet al cerrar.
      return this.taskConfig?.defaultTimeMinutes == null;
    }
    return this.taskConfig?.defaultTimeMinutes == null
      || !this.taskConfig?.odooTagIds?.length;
  }

  get formReadOnly(): boolean {
    return !this.isActiveTask || this.isConfigMissing || this.isUnassigned;
  }

  get configWarningMessage(): string {
    if (this.isUnassigned) return 'Asigná un técnico antes de continuar.';
    if (this.task.type === 'EXPIRATION_CONTROL') {
      if (this.expirationDetailError) {
        return 'No se pudo cargar el detalle del vencimiento. Cerrá y volvé a abrir la tarea para reintentar; si persiste, avisá al administrador (puede ser la conexión con InfraDoc).';
      }
      return 'El administrador debe configurar el tiempo estimado para este tipo de tarea antes de poder trabajarla.';
    }
    return 'El administrador debe configurar el tiempo estimado y los tags de Odoo para este tipo de tarea antes de poder trabajarla.';
  }

  get busy(): boolean { return this.completing || this.refreshingDoc; }

  get canComplete(): boolean {
    return this.isActiveTask
      && this.canExecute
      && !this.isConfigMissing
      && !this.isUnassigned
      && !(this.task.type === 'VEEAM_BACKUP' && this.loadingVeeamControl);
  }

  // ── Actions ──────────────────────────────────────────────────────────────────

  triggerFormComplete(): void {
    this.maintenanceForm?.submit();
    this.qnapForm?.submit();
    this.veeamForm?.submit();
    this.avControlForm?.submit();
    this.upsControlForm?.submit();
    this.serverHostForm?.submit();
    this.routerForm?.submit();
  }

  triggerFormSave(): void {
    this.maintenanceForm?.save();
  }

  triggerServerHostSave(): void {
    this.serverHostForm?.save();
  }

  triggerRouterFormSave(): void {
    this.routerForm?.save();
  }

  triggerQnapSave(): void {
    this.qnapForm?.save();
  }

  triggerVeeamSave(): void {
    this.veeamForm?.save();
  }

  triggerAvSave(): void {
    this.avControlForm?.save();
  }

  triggerUpsSave(): void {
    this.upsControlForm?.save();
  }

  onRequestSave(payload: MaintenancePayload): void {
    this.saveProgressMsg = '';
    this.saveProgressError = '';
    const wasInPending = this.effectiveStatus === 'PENDING';

    this.upsertLog(payload).pipe(
      switchMap(() => {
        if (wasInPending) {
          return this.tasksService.updateStatus(this.task.id, { status: 'IN_PROGRESS' }).pipe(
            tap(() => { this._currentStatus = 'IN_PROGRESS'; }),
          );
        }
        return of(null as unknown as Task);
      })
    ).subscribe({
      next: () => {
        this.saveProgressMsg = 'Progreso guardado.';
        if (wasInPending) this.taskStatusChanged.emit('IN_PROGRESS');
        this.loadDeviations();
      },
      error: () => { this.saveProgressError = 'No se pudo guardar el progreso. Intentá de nuevo.'; },
    });
  }

  // ── Documentación de InfraDoc ────────────────────────────────────────────────

  /** La ficha terminó de cargar: se informa lo que faltaba. Si falla, solo se pierde ese dato. */
  onDocLoaded(docCheck: unknown): void {
    if (!this.canExecute || !this.isActiveTask || this.isUnassigned) return;
    const { id, type } = this.task;
    this.logsService.recordDocStart(id, { type, docCheck }).subscribe({
      next: ({ docGapStart }) => { if (this.task.id === id) this.docGapStart = docGapStart; },
      error: () => { /* sin aviso: no le cambia nada al técnico */ },
    });
  }

  // Una relectura de la tarea anterior no debe abrir su popup sobre esta.
  private cancelDocRefresh(): void {
    this.refreshSub?.unsubscribe();
    this.refreshingDoc = false;
  }

  /** Relectura de la ficha según el tipo; null = el tipo no tiene ficha. */
  private refreshDocCheck(): Observable<unknown> | null {
    switch (this.task.type) {
      case 'SERVER_HOST_MAINTENANCE': return this.serverHostForm?.refreshDocCheck() ?? null;
      case 'ROUTER_MAINTENANCE':      return this.routerForm?.refreshDocCheck() ?? null;
      case 'QNAP_MAINTENANCE':        return this.qnapForm?.refreshDocCheck() ?? null;
      case 'UPS_CONTROL':
        return this.upsControlForm?.refreshDocCheck(this.infradocService.getUpsAssets(this.task.clientId)) ?? null;
      case 'VEEAM_BACKUP':
        return this.veeamControlService
          ? this.veeamForm?.refreshDocCheck(this.veeamControlService.get(this.task.id)) ?? null
          : null;
      default: return null;
    }
  }

  /** Antes de confirmar relee InfraDoc: lo que se completó con la tarea abierta tiene que contar. */
  onRequestComplete(payload: MaintenancePayload): void {
    if (!this.taskConfig || this.refreshingDoc) return;
    const refresh = this.refreshDocCheck();
    if (!refresh) {
      this.confirmComplete(payload);
      return;
    }
    this.refreshingDoc = true;
    this.refreshSub = refresh.pipe(
      take(1),
      timeout(DOC_REFRESH_TIMEOUT_MS),
      catchError(() => of(null)),
    ).subscribe(docCheck => {
      this.refreshingDoc = false;
      this.confirmComplete(docCheck ? { ...payload, docCheck } as MaintenancePayload : payload);
    });
  }

  private confirmComplete(payload: MaintenancePayload): void {
    if (!this.taskConfig) return;
    this.pendingPayload = payload;
    const groups = docGapGroups(payload as DocCheckSource);

    const data: ConfirmCloseDialogData = {
      mode: 'DONE',
      taskType: this.task.type,
      config: this.taskConfig,
      odooTicketId: this.task.odooTicketId,
      issuesSummary: this.detectIssues(payload),
      ...(groups.length > 0 ? { docGaps: { groups, total: docGapTotal(groups), start: this.docGapStart } } : {}),
    };

    this.dialog.open(ConfirmCloseDialogComponent, { data, panelClass: 'dlg-sm', maxWidth: '92vw' })
      .afterClosed()
      .subscribe((result: ConfirmCloseDialogResult | null) => {
        if (result?.confirmed) this.saveAndComplete(this.taskConfig!.defaultTimeMinutes!, result.docGapReason);
      });
  }

  private saveAndComplete(timeSpentMinutes: number, docGapReason?: string): void {
    if (!this.pendingPayload) return;
    this.confirmError = '';
    this.completing = true;

    let logSaved = false;
    this.upsertLog(this.pendingPayload).pipe(
      tap(() => { logSaved = true; }),
      switchMap(() => this.transitionToDone(timeSpentMinutes, docGapReason))
    ).subscribe({
      next: () => { this.completing = false; this.taskCompleted.emit(); this.loadDeviations(); },
      error: () => {
        this.completing = false;
        this.confirmError = logSaved
          ? 'Log guardado, pero no se pudo actualizar el estado de la tarea.'
          : 'No se pudo guardar el registro. Intentá de nuevo.';
      },
    });
  }

  onRequestNotDone(): void {
    if (!this.taskConfig) return;

    const data: ConfirmCloseDialogData = {
      mode: 'NOT_DONE',
      taskType: this.task.type,
      config: this.taskConfig,
      odooTicketId: this.task.odooTicketId,
      issuesSummary: { dcdiagErrors: [], veeamMissing: false, emptyFields: [] },
    };

    this.dialog.open(ConfirmCloseDialogComponent, { data, panelClass: 'dlg-sm', maxWidth: '92vw' })
      .afterClosed()
      .subscribe((result: { confirmed: boolean; reason?: string } | null) => {
        if (!result?.confirmed) return;
        this.tasksService.updateStatus(this.task.id, {
          status: 'NOT_DONE',
          reason: result.reason,
        }).subscribe({
          next: () => { this.taskNotDone.emit(); },
          error: () => { this.confirmError = 'No se pudo actualizar el estado de la tarea.'; },
        });
      });
  }

  // ── Private helpers ──────────────────────────────────────────────────────────

  private upsertLog(payload: MaintenancePayload): Observable<MaintenanceLog> {
    const notes = payload.notes ?? undefined;
    const body = notes !== undefined ? { payload, notes } : { payload };
    return this.logsService.create(this.task.id, body).pipe(
      catchError((err: HttpErrorResponse) => {
        if (err.status === 409) {
          return this.logsService.update(this.task.id, body);
        }
        return throwError(() => err);
      })
    );
  }

  private transitionToDone(timeSpentMinutes: number, docGapReason?: string): Observable<Task> {
    const done: UpdateTaskStatusPayload = { status: 'DONE', timeSpentMinutes, ...(docGapReason ? { docGapReason } : {}) };
    if (this.effectiveStatus === 'PENDING') {
      return this.tasksService.updateStatus(this.task.id, { status: 'IN_PROGRESS' }).pipe(
        tap(() => { this._currentStatus = 'IN_PROGRESS'; }),
        switchMap(() =>
          this.tasksService.updateStatus(this.task.id, done),
        ),
      );
    }
    return this.tasksService.updateStatus(this.task.id, done);
  }

  get odooLabel(): string | null {
    return this.task.odooTicketId != null ? formatOdooTicketId(this.task.odooTicketId) : null;
  }

  get odooLink(): string | null {
    if (this.task.odooTicketId == null) return null;
    const url = this.odooUrl.ticketUrl(this.task.odooTicketId);
    return url || null;
  }

  get veeamPayload(): VeeamBackupPayload | undefined {
    return this.savedPayload?.type === 'VEEAM_BACKUP'
      ? (this.savedPayload as VeeamBackupPayload)
      : undefined;
  }

  get avPayload(): AvControlPayload | undefined {
    return this.savedPayload?.type === 'AV_CONTROL'
      ? (this.savedPayload as AvControlPayload)
      : undefined;
  }

  get upsPayload(): UpsControlPayload | undefined {
    return this.savedPayload?.type === 'UPS_CONTROL'
      ? (this.savedPayload as UpsControlPayload)
      : undefined;
  }

  // ── Labels ──────────────────────────────────────────────────name───────────

  typeLabel(type: TaskType): string  {
    return type === 'EXPIRATION_CONTROL'
      ? expirationTypeLabel(this.task?.expirationType)
      : typeLabel(type);
  }
  typeBadge(type: TaskType): string  { return typeBadge(type); }
  statusLabel(status: string): string { return statusLabel(status as Parameters<typeof statusLabel>[0]); }
  statusBadge(status: string): string { return statusBadge(status as Parameters<typeof statusBadge>[0]); }
}
