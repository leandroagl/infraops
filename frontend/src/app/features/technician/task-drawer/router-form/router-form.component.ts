import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  ChangeDetectionStrategy
} from '@angular/core';
import { AbstractControl, FormArray, FormBuilder, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { catchError, finalize, map, Observable, of } from 'rxjs';
import { Task } from '../../../../core/models/task.models';
import { ClientInfrastructure, InfraAsset } from '../../../../core/models/infradoc.models';
import {
  HaPairChecks,
  HaPairEntry,
  MaintenancePayload,
  RouterChecks,
  RouterDocCheck,
  RouterEntry,
  RouterMaintenancePayload,
} from '../../../../core/models/maintenance-log.models';
import { HaPairDoc, RouterDoc, RouterKind, RouterProbe } from '../../../../core/models/router-doc.models';
import { InfradocService } from '../../../../core/services/infradoc.service';
import { allRouters, buildRouterDocCheck, haSameIp } from './router-doc-check';

const ROUTER_CONTROLS = ['firmware', 'backup', 'dualIsp'] as const;
const MIKROTIK_CONTROLS = ['vpnDisabledUsers', 'natOpenNoAddressList'] as const;
const HA_CONTROLS = ['vrrpRoles', 'priority', 'sameVersion', 'syncScript'] as const;

/** Misma regla que el backend (router-doc.rules.ts#routerKind). */
export function routerKindOf(make: string | null): RouterKind {
  const value = (make ?? '').trim().toLowerCase();
  if (value === 'mikrotik') return 'mikrotik';
  if (value === 'unifi' || value === 'ubiquiti') return 'unifi';
  return 'other';
}

/** "Versión instalada" solo es obligatoria si el firmware se actualizó. */
function versionRequiredIfUpdated(control: AbstractControl): ValidationErrors | null {
  const updated = control.parent?.get('firmware')?.value === 'updated';
  return updated && !String(control.value ?? '').trim() ? { required: true } : null;
}

interface HaPairSlot {
  masterId: number;
  backupId: number;
  title: string;
  /** Ficha en vivo (null en solo lectura). */
  doc: HaPairDoc | null;
  savedProbes?: HaPairEntry['probes'];
}

export interface SavedDocCard {
  name: string;
  labels: string[];
}

const haPairKey = (doc: RouterDoc): string =>
  doc.haPairs.map(p => `${p.master?.assetId ?? '-'}/${p.backup?.assetId ?? '-'}`).sort().join('|');

@Component({
    selector: 'app-router-form',
    templateUrl: './router-form.component.html',
    styleUrl: './router-form.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class RouterFormComponent implements OnChanges {
  @Input() task!: Task;
  @Input() infrastructure!: ClientInfrastructure;
  @Input() savedPayload: MaintenancePayload | null = null;
  @Input() readOnly = false;

  @Output() requestComplete = new EventEmitter<RouterMaintenancePayload>();
  @Output() requestSave     = new EventEmitter<RouterMaintenancePayload>();
  @Output() requestNotDone  = new EventEmitter<void>();
  /** Lo que falta en la ficha: al cargarla y si el par HA resulta con la misma IP. */
  @Output() docLoaded = new EventEmitter<RouterDocCheck>();

  form!: FormGroup;
  routerDoc: RouterDoc | null = null;
  docLoading = false;
  docLoadError = false;
  probes = new Map<number, RouterProbe>();
  probingIds = new Set<number>();
  haPairSlots: HaPairSlot[] = [];
  submitAttempted = false;
  private docLoadedForTask: string | null = null;

  constructor(private fb: FormBuilder, private infradocService: InfradocService) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['infrastructure'] && this.infrastructure) {
      this.buildForm();
      if (this.savedPayload) this.patchFormFromPayload(this.savedPayload);
      if (this.readOnly) this.buildHaPairsFromSaved();
      this.applyReadOnlyState();
    } else if (changes['savedPayload'] && this.savedPayload && this.form) {
      this.patchFormFromPayload(this.savedPayload);
    } else if (changes['readOnly'] && this.form) {
      this.applyReadOnlyState();
    }

    if ((changes['task'] || changes['readOnly'] || changes['infrastructure']) && this.task && this.form
        && !this.readOnly && this.docLoadedForTask !== this.task.id) {
      this.loadRouterDoc();
    }
  }

  get routerControls(): FormArray {
    return this.form.get('routers') as FormArray;
  }

  get haPairControls(): FormArray {
    return this.form.get('haPairs') as FormArray;
  }

  getRouterGroup(i: number): FormGroup {
    return this.routerControls.at(i) as FormGroup;
  }

  getHaPairGroup(i: number): FormGroup {
    return this.haPairControls.at(i) as FormGroup;
  }

  /** Índice del grupo de controles de un par en vivo; -1 = par incompleto (sin controles). */
  haPairIndex(pair: HaPairDoc): number {
    return this.haPairSlots.findIndex(s => s.masterId === pair.master?.assetId && s.backupId === pair.backup?.assetId);
  }

  kindOf(asset: InfraAsset): RouterKind {
    const live = this.routerDoc ? allRouters(this.routerDoc).find(r => r.assetId === asset.assetId) : undefined;
    if (live) return live.kind;
    const saved = this.savedRouterPayload?.router.find(r => r.routerId === asset.assetId)?.kind;
    return saved ?? routerKindOf(asset.make);
  }

  isProbingPair(pair: HaPairDoc): boolean {
    return [pair.master?.assetId, pair.backup?.assetId].some(id => id !== undefined && this.probingIds.has(id));
  }

  get savedDocCheck(): RouterDocCheck | null {
    return this.readOnly ? (this.savedRouterPayload?.docCheck ?? null) : null;
  }

  /** Solo lectura: una card por par guardado y por router suelto, con las etiquetas guardadas. */
  get savedDocCards(): SavedDocCard[] {
    const check = this.savedDocCheck;
    const saved = this.savedRouterPayload;
    if (!check || !saved) return [];
    const keys = [...check.missing, ...check.errors];
    const label = (k: string) => check.labels[k] ?? k;
    const nameOf = (id: number) => saved.router.find(r => r.routerId === id)?.routerName ?? `#${id}`;
    const paired = new Set<number>();

    const pairs = (saved.haPairs ?? []).map(p => {
      paired.add(p.masterId);
      paired.add(p.backupId);
      const mine = (k: string) => k.startsWith(`r:${p.masterId}:`) || k.startsWith(`r:${p.backupId}:`)
        || k === `HA_SAME_IP:${p.masterId}-${p.backupId}`;
      return { name: `Par HA · ${nameOf(p.masterId)} / ${nameOf(p.backupId)}`, labels: keys.filter(mine).map(label) };
    });
    const singles = saved.router
      .filter(r => !paired.has(r.routerId))
      .map(r => ({ name: r.routerName, labels: keys.filter(k => k.startsWith(`r:${r.routerId}:`)).map(label) }));
    return [...pairs, ...singles];
  }

  probeHa(ids: number[]): void {
    for (const id of ids) {
      this.probingIds.add(id);
      this.infradocService.probeRouterAccess(id)
        .pipe(finalize(() => this.probingIds.delete(id)))
        .subscribe({
          next: (probe) => {
            this.probes = new Map(this.probes).set(id, probe);
            this.emitIfHaSameIp();
          },
          error: () => { /* el botón queda habilitado para reintentar */ },
        });
    }
  }

  /** Este error de ficha recién aparece al probar los accesos: hay que avisarlo de nuevo. */
  private emitIfHaSameIp(): void {
    const doc = this.routerDoc;
    if (!doc || doc.networkLoadError || !doc.haPairs.some(p => haSameIp(p, this.probes))) return;
    this.docLoaded.emit(this.buildDocCheck(doc));
  }

  buildPayload(): RouterMaintenancePayload {
    const live = this.routerDoc ? allRouters(this.routerDoc) : [];
    const router: RouterEntry[] = this.infrastructure.routers.map((r, i) => {
      const ctrl = this.routerControls.at(i).getRawValue();
      const kind = this.kindOf(r);
      const applicable: readonly string[] = kind === 'mikrotik' ? [...ROUTER_CONTROLS, ...MIKROTIK_CONTROLS] : ROUTER_CONTROLS;
      const checks = Object.fromEntries(
        applicable.filter(c => ctrl[c] !== null && ctrl[c] !== undefined).map(c => [c, ctrl[c]]),
      ) as unknown as RouterChecks;
      const haRole = live.find(e => e.assetId === r.assetId)?.haRole
        ?? this.savedRouterPayload?.router.find(e => e.routerId === r.assetId)?.haRole;

      const entry: RouterEntry = { routerId: r.assetId, routerName: r.name, kind };
      if (haRole) entry.haRole = haRole;
      const version = String(ctrl.firmwareVersion ?? '').trim();
      if (ctrl.firmware === 'updated' && version) entry.firmwareVersion = version;
      entry.checks = checks;
      return entry;
    });

    const haPairs: HaPairEntry[] = this.haPairSlots.map((slot, i) => {
      const raw = this.getHaPairGroup(i).getRawValue();
      const pairEntry: HaPairEntry = {
        masterId: slot.masterId,
        backupId: slot.backupId,
        checks: Object.fromEntries(HA_CONTROLS.filter(c => raw[c] !== null).map(c => [c, raw[c]])) as unknown as HaPairChecks,
      };
      const probes = slot.doc ? this.pairProbes(slot.doc) : slot.savedProbes;
      if (probes?.length) pairEntry.probes = probes;
      return pairEntry;
    });

    const payload: RouterMaintenancePayload = {
      type: 'ROUTER_MAINTENANCE',
      router,
      notes: this.form.getRawValue().notes || undefined,
    };
    if (haPairs.length) payload.haPairs = haPairs;
    if (this.routerDoc && !this.docLoadError) {
      payload.docCheck = this.buildDocCheck(this.routerDoc);
    }
    return payload;
  }

  submit(): void {
    this.submitAttempted = true;
    // Sin esperar la ficha se cerraría sin docCheck ni controles del par HA.
    if (this.docLoading) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.requestComplete.emit(this.buildPayload());
  }

  save(): void {
    this.requestSave.emit(this.buildPayload());
  }

  submitNotDone(): void {
    this.requestNotDone.emit();
  }

  /**
   * Relee la ficha al completar, sin tocar los controles. null = no se pudo: vale la primera lectura.
   * Si cambiaron los pares HA la pantalla queda como estaba: rearmarla borraría lo cargado.
   */
  refreshDocCheck(): Observable<RouterDocCheck | null> {
    return this.infradocService.getRouterDoc(this.task.clientId).pipe(
      map((doc) => {
        if (doc.networkLoadError) return null;
        if (this.routerDoc && haPairKey(this.routerDoc) === haPairKey(doc)) this.routerDoc = doc;
        return this.buildDocCheck(doc);
      }),
      catchError(() => of(null)),
    );
  }

  private buildDocCheck(doc: RouterDoc): RouterDocCheck {
    return buildRouterDocCheck(doc, this.probes, new Date().toISOString());
  }

  private get savedRouterPayload(): RouterMaintenancePayload | null {
    return this.savedPayload?.type === 'ROUTER_MAINTENANCE' ? this.savedPayload as RouterMaintenancePayload : null;
  }

  private pairProbes(pair: HaPairDoc): NonNullable<HaPairEntry['probes']> {
    const sameIp = haSameIp(pair, this.probes);
    return [pair.master, pair.backup]
      .map(r => (r ? this.probes.get(r.assetId) : undefined))
      .filter((p): p is RouterProbe => !!p)
      .map(p => ({ assetId: p.assetId, reachable: p.reachable, sameIp }));
  }

  private loadRouterDoc(): void {
    this.docLoadedForTask = this.task.id;
    this.docLoadError = false;
    this.docLoading = true;
    this.infradocService.getRouterDoc(this.task.clientId).subscribe({
      next: (doc) => {
        this.routerDoc = doc;
        this.docLoading = false;
        this.applyKindValidators();
        this.buildHaPairsFromDoc(doc);
        if (!doc.networkLoadError) this.docLoaded.emit(this.buildDocCheck(doc));
      },
      error: () => { this.docLoadError = true; this.docLoading = false; },
    });
  }

  private buildForm(): void {
    this.form = this.fb.group({
      routers: this.fb.array(
        this.infrastructure.routers.map(() => {
          const group = this.fb.group({
            firmware:             [null as string | null],
            firmwareVersion:      ['', versionRequiredIfUpdated],
            backup:               [null as string | null],
            vpnDisabledUsers:     [null as string | null],
            natOpenNoAddressList: [null as string | null],
            dualIsp:              [null as string | null],
          });
          group.get('firmware')!.valueChanges.subscribe(() => group.get('firmwareVersion')!.updateValueAndValidity());
          return group;
        }),
      ),
      haPairs: this.fb.array([]),
      notes: [''],
    });
    this.haPairSlots = [];
    this.applyKindValidators();
  }

  /** Requeridos según el tipo de router (VPN/NAT solo en MikroTik). */
  private applyKindValidators(): void {
    this.infrastructure.routers.forEach((asset, i) => {
      const group = this.getRouterGroup(i);
      const kind = this.kindOf(asset);
      for (const c of ROUTER_CONTROLS) group.get(c)!.setValidators(Validators.required);
      for (const c of MIKROTIK_CONTROLS) group.get(c)!.setValidators(kind === 'mikrotik' ? Validators.required : null);
      Object.values(group.controls).forEach(c => c.updateValueAndValidity({ emitEvent: false }));
    });
  }

  private buildHaPairsFromDoc(doc: RouterDoc): void {
    this.setHaPairSlots(doc.haPairs
      .filter(p => p.master && p.backup)
      .map(p => ({ masterId: p.master!.assetId, backupId: p.backup!.assetId, title: p.locationName, doc: p })));
  }

  private buildHaPairsFromSaved(): void {
    const saved = this.savedRouterPayload;
    const nameOf = (id: number) => saved?.router.find(r => r.routerId === id)?.routerName ?? `#${id}`;
    this.setHaPairSlots((saved?.haPairs ?? []).map(p => ({
      masterId: p.masterId, backupId: p.backupId, title: `${nameOf(p.masterId)} / ${nameOf(p.backupId)}`,
      doc: null, savedProbes: p.probes,
    })));
  }

  private setHaPairSlots(slots: HaPairSlot[]): void {
    this.haPairSlots = slots;
    const array = this.haPairControls;
    array.clear({ emitEvent: false });
    const savedPairs = this.savedRouterPayload?.haPairs ?? [];
    for (const slot of slots) {
      const group = this.fb.group(Object.fromEntries(HA_CONTROLS.map(c => [c, [null as string | null, Validators.required]])));
      const saved = savedPairs.find(p => p.masterId === slot.masterId && p.backupId === slot.backupId);
      if (saved) group.patchValue({ ...saved.checks }, { emitEvent: false });
      array.push(group, { emitEvent: false });
    }
    this.applyReadOnlyState();
  }

  private applyReadOnlyState(): void {
    if (!this.form) return;
    if (this.readOnly) {
      this.form.disable({ emitEvent: false });
    } else {
      this.form.enable({ emitEvent: false });
    }
  }

  private patchFormFromPayload(payload: MaintenancePayload): void {
    if (payload.type !== 'ROUTER_MAINTENANCE') return;
    const saved = payload as RouterMaintenancePayload;

    this.form.patchValue({ notes: saved.notes ?? '' });

    this.infrastructure.routers.forEach((router, i) => {
      const entry = saved.router?.find(r => r.routerId === router.assetId);
      if (!entry) return;
      if (entry.checks) {
        this.routerControls.at(i).patchValue({ ...entry.checks, firmwareVersion: entry.firmwareVersion ?? '' });
      } else {
        // Legado (checkboxes): true → valor positivo; false no dice nada, queda vacío.
        this.routerControls.at(i).patchValue({
          firmware: entry.firmwareUpdated ? 'updated' : null,
          firmwareVersion: entry.firmwareVersion ?? '',
          backup: entry.backupDone ? 'yes' : null,
        });
      }
    });

    for (const [i, slot] of this.haPairSlots.entries()) {
      const p = saved.haPairs?.find(x => x.masterId === slot.masterId && x.backupId === slot.backupId);
      if (p) this.getHaPairGroup(i).patchValue({ ...p.checks });
    }
  }
}
