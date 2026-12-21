import { Component, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { catchError, forkJoin, of } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { HelpdeskTeamDto, IntegrationConfigService } from '../../../core/services/integration-config.service';
import { SlaDigestConfigDto, SlaDigestSendResult, SlaDigestService } from '../../../core/services/sla-digest.service';
import { ToastService } from '../../../shared/components/toast/toast.service';

const WEEKDAYS = [
  { value: 1, label: 'L' }, { value: 2, label: 'M' }, { value: 3, label: 'X' }, { value: 4, label: 'J' },
  { value: 5, label: 'V' }, { value: 6, label: 'S' }, { value: 7, label: 'D' },
];

const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) =>
  `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const sameList = (a: number[], b: number[]): boolean =>
  a.length === b.length && [...a].sort().every((v, i) => v === [...b].sort()[i]);

/**
 * Admin → Automatización → Resumen SLA: encendido (se guarda al tocarlo), hora, días y equipos
 * (botón Guardar). "Enviar ahora" solo en desarrollo: build sin production y backend que lo habilita.
 */
@Component({
    selector: 'app-sla-digest-config',
    templateUrl: './sla-digest-config.component.html',
    styleUrl: './sla-digest-config.component.scss',
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class SlaDigestConfigComponent implements OnInit {
  readonly weekdayOptions = WEEKDAYS;
  readonly timeOptions = TIME_OPTIONS;
  devBuild = !environment.production;

  config: SlaDigestConfigDto | null = null;
  teams: HelpdeskTeamDto[] = [];
  loading = true;
  loadError = false;
  saving = false;
  sending = false;

  sendTime = '09:00';
  weekdays: number[] = [];
  teamIds: number[] = [];

  constructor(
    private readonly svc: SlaDigestService,
    private readonly integrations: IntegrationConfigService,
    private readonly toast: ToastService,
  ) {}

  ngOnInit(): void {
    // Sin equipos de Odoo (caído) la pantalla carga igual: se puede apagar el resumen.
    this.loading = true;
    this.loadError = false;
    forkJoin({ config: this.svc.getConfig(), teams: this.integrations.getHelpdeskTeams().pipe(catchError(() => of([] as HelpdeskTeamDto[]))) }).subscribe({
      next: ({ config, teams }) => {
        this.teams = teams;
        this.applyConfig(config);
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.loadError = true;
      },
    });
  }

  get showSendNow(): boolean {
    return this.devBuild && !!this.config?.sendNowAvailable;
  }

  get dirty(): boolean {
    const c = this.config;
    if (!c) return false;
    return c.sendTime !== this.sendTime || !sameList(c.weekdays, this.weekdays) || !sameList(c.teamIds, this.teamIds);
  }

  get canSave(): boolean {
    return this.dirty && !this.saving && this.weekdays.length > 0 && this.teamIds.length > 0;
  }

  get scheduleLabel(): string {
    const days = WEEKDAYS.filter(d => this.config?.weekdays.includes(d.value)).map(d => d.label).join(' ');
    return `${days || 'Sin días'} · ${this.config?.sendTime ?? ''}`;
  }

  get lastSentLabel(): string {
    const d = this.config?.lastSentOn;
    if (!d) return 'Último envío: todavía ninguno';
    const [y, m, day] = d.split('-');
    return `Último envío: ${day}/${m}/${y}`;
  }

  onToggle(enabled: boolean): void {
    if (!this.config) return;
    const previous = this.config.enabled;
    this.config = { ...this.config, enabled };
    this.svc.updateConfig({ enabled }).subscribe({
      error: err => {
        this.config = this.config ? { ...this.config, enabled: previous } : null;
        this.toast.error(err?.error?.message ?? 'No se pudo guardar el estado del resumen');
      },
    });
  }

  save(): void {
    if (!this.canSave) return;
    this.saving = true;
    this.svc.updateConfig({ sendTime: this.sendTime, weekdays: this.weekdays, teamIds: this.teamIds }).subscribe({
      next: config => {
        this.saving = false;
        this.applyConfig(config);
        this.toast.ok('Resumen SLA guardado');
      },
      error: err => {
        this.saving = false;
        this.toast.error(err?.error?.message ?? 'No se pudo guardar el resumen SLA');
      },
    });
  }

  sendNow(): void {
    this.sending = true;
    this.svc.sendNow().subscribe({
      next: r => {
        this.sending = false;
        this.notifySend(r);
      },
      error: err => {
        this.sending = false;
        this.toast.error(err?.error?.message ?? 'No se pudo enviar el resumen');
      },
    });
  }

  private notifySend(r: SlaDigestSendResult): void {
    if (r.failed > 0) {
      this.toast.warn(`Resumen enviado con errores · ${plural(r.sent, 'chat', 'chats')} · ${plural(r.failed, 'fallido', 'fallidos')}`);
    } else {
      this.toast.ok(`Resumen enviado · ${plural(r.sent, 'chat', 'chats')} · ${plural(r.mailed, 'mail', 'mails')}`);
    }
  }

  private applyConfig(config: SlaDigestConfigDto): void {
    this.config = config;
    this.sendTime = config.sendTime;
    this.weekdays = [...config.weekdays];
    this.teamIds = [...config.teamIds];
  }
}
