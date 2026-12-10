import { Component, OnInit, OnDestroy } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { debounceTime, switchMap, takeUntil } from 'rxjs/operators';
import { forkJoin } from 'rxjs';
import { ClientSchedule, RotationConfig, ScheduleGroup } from '../../../core/models/schedule.models';
import { SchedulesService } from '../../../core/services/schedules.service';
import { RotationModalComponent } from './rotation-modal/rotation-modal.component';
import { ToastService } from '../../../shared/components/toast/toast.service';

@Component({
  selector: 'app-config-tab',
  templateUrl: './config-tab.component.html',
  styleUrl: './config-tab.component.scss',
})
export class ConfigTabComponent implements OnInit, OnDestroy {
  rules: ClientSchedule[] = [];
  rotationConfig: RotationConfig | null = null;
  filterGroup: ScheduleGroup | 'ALL' = 'ALL';
  filterTechnicianId: string | 'ALL' = 'ALL';
  searchTerm = '';
  displayedColumns = ['client', 'group', 'months', 'technician'];
  loading = false;
  technicians: Array<{ id: string; name: string; avatarUrl: string | null }> = [];

  private readonly saveSubject = new Subject<{
    clientId: string;
    scheduleGroup: ScheduleGroup;
    technicianId: string | null;
  }>();
  private readonly destroy$ = new Subject<void>();

  constructor(
    private readonly schedulesService: SchedulesService,
    private readonly dialog: MatDialog,
    private readonly toast: ToastService,
  ) {}

  ngOnInit(): void {
    this.load();
    this.schedulesService.getRotationConfig().subscribe(cfg => { this.rotationConfig = cfg; });
    this.saveSubject.pipe(
      debounceTime(300),
      switchMap(change => this.schedulesService.upsert(change.clientId, {
        scheduleGroup: change.scheduleGroup,
        technicianId: change.technicianId,
      })),
      takeUntil(this.destroy$),
    ).subscribe({
      next: updated => {
        const idx = this.rules.findIndex(r => r.clientId === updated.clientId);
        if (idx !== -1) this.rules[idx] = updated;
        this.toast.ok('Guardado');
      },
      error: () => this.toast.error('Error al guardar'),
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  get filterSelectedTech(): { id: string; name: string; avatarUrl: string | null } | null {
    if (!this.filterTechnicianId || this.filterTechnicianId === 'ALL') return null;
    return this.technicians.find(t => t.id === this.filterTechnicianId) ?? null;
  }

  getTechForRule(rule: ClientSchedule): { id: string; name: string; avatarUrl: string | null } | null {
    if (!rule.technicianId) return null;
    return this.technicians.find(t => t.id === rule.technicianId) ?? null;
  }

  private load(): void {
    this.loading = true;
    forkJoin({
      schedules: this.schedulesService.findAll(),
      clients: this.schedulesService.getClients(),
      technicians: this.schedulesService.getTechnicians(),
    }).subscribe({
      next: ({ schedules, clients, technicians }) => {
        const scheduleMap = new Map(schedules.map(s => [s.clientId, s]));
        this.rules = clients
          .filter(c => c.isActive)
          .map(c => scheduleMap.get(c.id) ?? {
            id: '',
            clientId: c.id,
            client: { id: c.id, name: c.name },
            scheduleGroup: null,
            technicianId: null,
            technician: null,
            isActive: true,
          } as ClientSchedule);
        this.technicians = technicians.map(t => ({ id: t.id, name: t.user?.name ?? t.id, avatarUrl: t.user?.avatarUrl ?? null }));
        this.loading = false;
      },
      error: () => { this.loading = false; },
    });
  }

  get filteredRules(): ClientSchedule[] {
    return this.rules.filter(r => {
      const matchGroup      = this.filterGroup === 'ALL' || r.scheduleGroup === this.filterGroup;
      const matchTechnician = this.filterTechnicianId === 'ALL' || r.technicianId === this.filterTechnicianId;
      const matchSearch     = !this.searchTerm ||
        r.client.name.toLowerCase().includes(this.searchTerm.toLowerCase());
      return matchGroup && matchTechnician && matchSearch;
    });
  }

  monthsLabel(group: ScheduleGroup): string {
    if (group === 'BIMONTHLY_EVEN') return 'Feb · Abr · Jun · Ago · Oct · Dic';
    if (group === 'BIMONTHLY_ODD')  return 'Ene · Mar · May · Jul · Sep · Nov';
    return '—';
  }

  onGroupChange(rule: ClientSchedule, group: ScheduleGroup): void {
    rule.scheduleGroup = group;
    this.saveSubject.next({ clientId: rule.clientId, scheduleGroup: group, technicianId: rule.technicianId });
  }

  onTechnicianChange(rule: ClientSchedule, technicianId: string | null): void {
    rule.technicianId = technicianId;
    this.saveSubject.next({ clientId: rule.clientId, scheduleGroup: rule.scheduleGroup, technicianId });
  }

  groupToggleClass(group: ScheduleGroup): string {
    if (group === 'BIMONTHLY_EVEN') return 'grp--ok';
    if (group === 'BIMONTHLY_ODD')  return 'grp--warn';
    return 'grp--neutral';
  }

  openRotationModal(): void {
    const ref = this.dialog.open(RotationModalComponent, {
      panelClass: 'dlg-md', maxWidth: '92vw',
      data: this.rotationConfig,
    });
    ref.afterClosed().subscribe((saved: RotationConfig | undefined) => {
      if (saved) this.rotationConfig = saved;
    });
  }
}
