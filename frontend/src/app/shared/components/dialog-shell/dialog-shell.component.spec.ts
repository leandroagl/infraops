import { ApplicationRef, Component, ChangeDetectionStrategy } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { DialogIntent, DialogShellComponent } from './dialog-shell.component';

@Component({
    template: `
    <app-dialog-shell [title]="title" [subtitle]="subtitle" [intent]="intent" [closable]="closable">
      <svg icon class="projected-icon"></svg>
      <div class="projected-body">cuerpo</div>
      @if (withNote) {
        <span foot-note class="projected-note">Cambios sin guardar</span>
      }
      <ng-container actions><span class="projected-action">Guardar</span></ng-container>
    </app-dialog-shell>
    `,
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class HostComponent {
  title = 'Licencias';
  subtitle: string | null = 'Vencimientos';
  intent: DialogIntent = 'accent';
  closable = true;
  withNote = false;
}

describe('DialogShellComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let dialogRef: { close: jasmine.Spy };
  const el = () => fixture.nativeElement as HTMLElement;
  const q = (sel: string) => el().querySelector(sel) as HTMLElement | null;

  const render = (o: Partial<HostComponent> = {}) => {
    Object.assign(host, o);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    dialogRef = { close: jasmine.createSpy('close') };
    await TestBed.configureTestingModule({
      declarations: [DialogShellComponent, HostComponent],
      imports: [NoopAnimationsModule, MatButtonModule, MatDialogModule],
      providers: [{ provide: MatDialogRef, useValue: dialogRef }],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
  });

  it('renderiza título y subtítulo', () => {
    render();
    expect(q('.dlg-title')?.textContent?.trim()).toBe('Licencias');
    expect(q('.dlg-subtitle')?.textContent?.trim()).toBe('Vencimientos');
  });

  it('sin subtítulo no renderiza .dlg-subtitle', () => {
    render({ subtitle: null });
    expect(q('.dlg-subtitle')).toBeNull();
  });

  it('aplica la clase de intención (default accent)', () => {
    render();
    const shell = q('app-dialog-shell')!;
    expect(shell.classList.contains('dlg-intent--accent')).toBe(true);
    render({ intent: 'crit' });
    expect(shell.classList.contains('dlg-intent--crit')).toBe(true);
    expect(shell.classList.contains('dlg-intent--accent')).toBe(false);
  });

  it('proyecta ícono, cuerpo y acciones en su lugar', () => {
    render();
    expect(q('.dlg-icon .projected-icon')).not.toBeNull();
    expect(q('.dlg-body .projected-body')).not.toBeNull();
    expect(q('.dlg-footer .projected-action')).not.toBeNull();
  });

  it('foot-note queda vacío (oculto por :empty) si no se proyecta', () => {
    render();
    expect(q('.dlg-foot-note')?.children.length ?? 0).toBe(0);
    render({ withNote: true });
    expect(q('.dlg-foot-note .projected-note')).not.toBeNull();
  });

  it('✕ cierra el diálogo sin valor', () => {
    render();
    const close = q('button.dlg-close');
    expect(close).not.toBeNull();
    close!.click();
    expect(dialogRef.close).toHaveBeenCalled();
    expect(dialogRef.close.calls.mostRecent().args[0]).toBeFalsy();
  });

  it('closable=false oculta la ✕', () => {
    render({ closable: false });
    expect(q('button.dlg-close')).toBeNull();
  });
});

@Component({
    template: `
    <app-dialog-shell title="Nuevo usuario">
      <input class="first-field" />
      <ng-container actions>
        <button mat-stroked-button>Cancelar</button>
        <button mat-flat-button class="dlg-primary">Un botón con texto bastante largo</button>
      </ng-container>
    </app-dialog-shell>
  `,
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
class RealDialogComponent {}

describe('DialogShellComponent dentro de un MatDialog real', () => {
  let dialog: MatDialog;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [DialogShellComponent, RealDialogComponent],
      imports: [NoopAnimationsModule, MatButtonModule, MatDialogModule],
    }).compileComponents();
    dialog = TestBed.inject(MatDialog);
  });

  afterEach(() => dialog.closeAll());

  const open = async () => {
    const ref = dialog.open(RealDialogComponent, { panelClass: 'dlg-sm' });
    const appRef = TestBed.inject(ApplicationRef);
    appRef.tick();
    await new Promise(r => setTimeout(r, 50));
    appRef.tick();
    await new Promise(r => setTimeout(r, 50));
    return ref;
  };

  it('el contenedor queda nombrado por el título (aria-labelledby)', async () => {
    await open();
    const container = document.querySelector('mat-dialog-container')!;
    const id = container.getAttribute('aria-labelledby');
    expect(id).toBeTruthy();
    expect(document.getElementById(id!)?.textContent?.trim()).toBe('Nuevo usuario');
  });

  it('el foco inicial va al primer campo del cuerpo, no a la ✕', async () => {
    await open();
    const x = document.querySelector('button.dlg-close') as HTMLButtonElement | null;
    expect(document.activeElement?.classList.contains('first-field')).toBe(true);
  });

  it('el pie hace wrap para que los botones no se salgan en pantallas angostas', async () => {
    await open();
    const footer = document.querySelector('.dlg-footer') as HTMLElement;
    expect(getComputedStyle(footer).flexWrap).toBe('wrap');
  });
});
