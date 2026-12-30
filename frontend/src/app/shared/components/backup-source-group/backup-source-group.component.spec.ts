import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, ChangeDetectionStrategy } from '@angular/core';
import { BackupSourceGroupComponent } from './backup-source-group.component';

@Component({
    template: `
    <app-backup-source-group [title]="title" [subtitle]="sub" [state]="state" [badge]="badge"
                             [troubleshoot]="trouble" [error]="error">
      <div class="row-x">job</div>
    </app-backup-source-group>`,
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class HostComponent {
  title = 'Veeam';
  sub: string | null = '47street.ondravirtual.com.ar:9419';
  state: 'ok' | 'warn' | 'crit' = 'ok';
  badge: string | null = 'conectado';
  trouble: { title: string; checks: string[] } | null = null;
  error: string | null = null;
}

describe('BackupSourceGroupComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ declarations: [BackupSourceGroupComponent, HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
  });

  it('header con título, subtítulo, badge y el contenido proyectado', () => {
    fixture.detectChanges();
    expect(el().querySelector('.bsg-title')?.textContent?.trim()).toBe('Veeam');
    expect(el().querySelector('.bsg-sub')?.textContent?.trim()).toBe('47street.ondravirtual.com.ar:9419');
    expect(el().querySelector('.bsg-probe')?.textContent?.trim()).toBe('conectado');
    expect(el().querySelector('.row-x')).not.toBeNull();
    expect(el().querySelector('.bsg')?.classList).toContain('bsg--ok');
    expect(el().querySelector('.bsg-trouble')).toBeNull();
  });

  it('caído: estado crit, aviso con causas y el error técnico', () => {
    host.state = 'crit';
    host.badge = 'no responde';
    host.trouble = { title: 'El servidor no responde', checks: ['NAT del puerto 9420', 'Firewall'] };
    host.error = 'timeout of 15000ms exceeded';
    fixture.detectChanges();
    expect(el().querySelector('.bsg')?.classList).toContain('bsg--crit');
    const t = el().querySelector('.bsg-trouble')!;
    expect(t.textContent).toContain('Revisar configuración · El servidor no responde');
    expect(t.querySelectorAll('li').length).toBe(2);
    expect(t.textContent).toContain('timeout of 15000ms exceeded');
  });

  it('error sin checklist (JetBackup/Acronis): muestra solo el error', () => {
    host.state = 'crit';
    host.error = 'ECONNREFUSED';
    fixture.detectChanges();
    expect(el().querySelector('.bsg-trouble li')).toBeNull();
    expect(el().querySelector('.bsg-trouble')?.textContent).toContain('ECONNREFUSED');
  });
});
