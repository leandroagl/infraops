import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError, Subject } from 'rxjs';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { UsersComponent } from './users.component';
import { PasswordDisplayDialogComponent } from './password-display-dialog/password-display-dialog.component';
import { UsersService } from '../../../core/services/users.service';
import { AuthService } from '../../../core/services/auth.service';
import { User } from '../../../core/models/user.models';
import { SharedModule } from '../../../shared/shared.module';
import { ToastService } from '../../../shared/components/toast/toast.service';

const seedAdmin: User = {
  id: 'seed-id',
  name: 'Admin ONDRA',
  email: 'admininfraops@ondra.com.ar',
  role: 'ADMIN',
  mustChangePassword: false,
  isActive: true,
  technicianId: null,
  avatarUrl: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const techUser: User = {
  id: 'user-2',
  name: 'Valen Técnico',
  email: 'valen@ondra.com.ar',
  role: 'TECHNICIAN',
  mustChangePassword: false,
  isActive: true,
  technicianId: 'tech-1',
  avatarUrl: null,
  createdAt: '2026-01-15T00:00:00.000Z',
};

describe('UsersComponent', () => {
  let component: UsersComponent;
  let fixture: ComponentFixture<UsersComponent>;
  let usersServiceSpy: jasmine.SpyObj<UsersService>;
  let authServiceSpy: jasmine.SpyObj<AuthService>;
  let dialog: MatDialog;

  beforeEach(async () => {
    usersServiceSpy = jasmine.createSpyObj('UsersService', [
      'getAll', 'updateStatus', 'resetPassword', 'remove', 'unlock', 'revokeSessions',
    ]);
    authServiceSpy = jasmine.createSpyObj('AuthService', ['getCurrentUser']);
    usersServiceSpy.getAll.and.returnValue(of([seedAdmin, techUser]));
    authServiceSpy.getCurrentUser.and.returnValue({
      id: 'current-id', name: 'Current Admin', email: 'current@ondra.com.ar', role: 'ADMIN', technicianId: null, avatarUrl: null,
    });

    await TestBed.configureTestingModule({
      declarations: [UsersComponent, PasswordDisplayDialogComponent],
      imports: [
        MatDialogModule,
        MatMenuModule,
        MatSnackBarModule,
        FormsModule,
        MatButtonModule,
        MatFormFieldModule,
        MatInputModule,
        MatIconModule,
        MatProgressBarModule,
        NoopAnimationsModule,
        SharedModule,
      ],
      providers: [
        { provide: UsersService, useValue: usersServiceSpy },
        { provide: AuthService, useValue: authServiceSpy },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UsersComponent);
    component = fixture.componentInstance;
    dialog = TestBed.inject(MatDialog);
    fixture.detectChanges();
  });

  it('carga usuarios en ngOnInit', () => {
    expect(usersServiceSpy.getAll).toHaveBeenCalledTimes(1);
    expect(component.users).toEqual([seedAdmin, techUser]);
  });

  it('setea error y loading=false cuando getAll falla', () => {
    usersServiceSpy.getAll.and.returnValue(throwError(() => new Error('Network')));
    component.loadUsers();
    expect(component.error).toBeTruthy();
    expect(component.loading).toBeFalse();
  });

  it('loadUsers() cancela la suscripción cuando el componente se destruye (takeUntilDestroyed)', () => {
    let teardownCalled = false;
    usersServiceSpy.getAll.and.returnValue(new Observable<User[]>(() => () => { teardownCalled = true; }));
    component.loadUsers();
    fixture.destroy();
    expect(teardownCalled).toBe(true);
  });

  describe('layout dr-* (una sola card)', () => {
    const el = () => fixture.nativeElement as HTMLElement;
    const inactive: User = { ...techUser, id: 'user-3', name: 'Ex Técnico', email: 'ex@ondra.com.ar', isActive: false };
    const me: User = { ...seedAdmin, id: 'current-id', name: 'Current Admin', email: 'current@ondra.com.ar' };

    beforeEach(() => {
      component.users = [seedAdmin, techUser, inactive, me];
      fixture.detectChanges();
    });

    it('una sola card con una fila por usuario, sin tabla', () => {
      expect(el().querySelector('table')).toBeNull();
      expect(el().querySelectorAll('.dr-group').length).toBe(1);
      expect(el().querySelectorAll('.usr-row').length).toBe(4);
      expect(el().querySelector('.dr-group-count')?.textContent?.trim()).toBe('3 activos de 4');
    });

    it('resume total, activos e inactivos', () => {
      expect(component.summary).toEqual({ total: 4, active: 3, inactive: 1 });
    });

    it('atenúa los inactivos y marca el usuario propio con "vos" y sin menú', () => {
      const rows = el().querySelectorAll('.usr-row');
      expect(rows[2].classList.contains('usr-row--off')).toBe(true);
      expect(rows[3].querySelector('.usr-me')?.textContent?.trim()).toBe('vos');
      expect(rows[3].querySelector('[aria-label="Acciones"]')).toBeNull();
      expect(rows[1].querySelector('[aria-label="Acciones"]')).not.toBeNull();
    });

    it('muestra el chip de rol y si tiene perfil técnico', () => {
      const row = el().querySelectorAll('.usr-row')[1];
      expect(row.querySelector('.badge')?.textContent?.trim()).toBe('Técnico');
      expect(row.textContent).toContain('perfil técnico');
      expect(el().querySelectorAll('.usr-row')[0].textContent).not.toContain('perfil técnico');
    });

    it('el buscador filtra por nombre, email o rol', () => {
      component.search = 'valen';
      expect(component.filtered.map(u => u.id)).toEqual(['user-2']);
      component.search = 'ex@ondra';
      expect(component.filtered.map(u => u.id)).toEqual(['user-3']);
      component.search = 'pantalla';
      fixture.detectChanges();
      expect(el().querySelector('.adm-empty')?.textContent).toContain('Ningún usuario coincide');
    });

    it('muestra el error de carga con reintento', () => {
      component.error = 'No se pudieron cargar los usuarios.';
      fixture.detectChanges();
      expect(el().querySelector('.cfg-error')?.textContent).toContain('No se pudieron cargar los usuarios.');
    });
  });

  describe('isSeedAdmin()', () => {
    it('devuelve true para el email del seed admin', () => {
      expect(component.isSeedAdmin(seedAdmin)).toBeTrue();
    });
    it('devuelve false para otros usuarios', () => {
      expect(component.isSeedAdmin(techUser)).toBeFalse();
    });
  });

  describe('isCurrentUser()', () => {
    it('devuelve true cuando el id coincide con el usuario logueado', () => {
      const me: User = { ...techUser, id: 'current-id' };
      expect(component.isCurrentUser(me)).toBeTrue();
    });
    it('devuelve false para otros usuarios', () => {
      expect(component.isCurrentUser(techUser)).toBeFalse();
    });
  });

  describe('roleBadgeClass()', () => {
    it('ADMIN → badge--accent',       () => expect(component.roleBadgeClass('ADMIN')).toBe('badge--accent'));
    it('TL → badge--srv',             () => expect(component.roleBadgeClass('TL')).toBe('badge--srv'));
    it('COORDINATOR → badge--purple', () => expect(component.roleBadgeClass('COORDINATOR')).toBe('badge--purple'));
    it('TECHNICIAN → badge--neutral', () => expect(component.roleBadgeClass('TECHNICIAN')).toBe('badge--neutral'));
    it('DISPLAY → badge--neutral',    () => expect(component.roleBadgeClass('DISPLAY')).toBe('badge--neutral'));
  });

  describe('roleLabel()', () => {
    it('DISPLAY → Pantalla', () => expect(component.roleLabel('DISPLAY')).toBe('Pantalla'));
  });

  describe('bloqueo de cuenta', () => {
    const lockedUntil = new Date(2026, 11, 16, 14, 5).toISOString();

    it('muestra el chip "Bloqueado hasta HH:mm" si lockedUntil', () => {
      component.users = [{ ...techUser, lockedUntil }];
      fixture.detectChanges();

      const chip: HTMLElement | null = fixture.nativeElement.querySelector('.usr-locked');
      expect(chip?.textContent).toContain('Bloqueado hasta 14:05');
    });

    it('no muestra el chip si lockedUntil es null', () => {
      component.users = [{ ...techUser, lockedUntil: null }];
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.usr-locked')).toBeNull();
    });

    it('unlock llama al servicio, actualiza la fila local sin recargar y avisa con toast ok', () => {
      const toast = TestBed.inject(ToastService);
      spyOn(toast, 'ok');
      const loadSpy = spyOn(component, 'loadUsers').and.callThrough();
      component.users = [seedAdmin, { ...techUser, lockedUntil }];
      usersServiceSpy.unlock.and.returnValue(of({ ...techUser, lockedUntil: null }));

      component.unlock(component.users[1]);

      expect(usersServiceSpy.unlock).toHaveBeenCalledWith(techUser.id);
      expect(loadSpy).not.toHaveBeenCalled();
      expect(component.users[1].lockedUntil).toBeNull();
      expect(toast.ok).toHaveBeenCalledWith('Cuenta desbloqueada · Valen Técnico');
    });

    it('unlock con error muestra toast de error con el mensaje del backend', () => {
      const toast = TestBed.inject(ToastService);
      spyOn(toast, 'error');
      usersServiceSpy.unlock.and.returnValue(throwError(() => ({ error: { message: 'Usuario no encontrado' } })));

      component.unlock({ ...techUser, lockedUntil });

      expect(toast.error).toHaveBeenCalledWith('Usuario no encontrado');
    });
  });

  describe('toggleStatus()', () => {
    it('chama updateStatus con el id y el estado invertido', () => {
      usersServiceSpy.updateStatus.and.returnValue(of({ ...techUser, isActive: false }));
      component.toggleStatus(techUser);
      expect(usersServiceSpy.updateStatus).toHaveBeenCalledWith(techUser.id, false);
    });

    it('actualiza el usuario en el array local sin recargar desde la API', () => {
      const loadSpy = spyOn(component, 'loadUsers').and.callThrough();
      component.users = [seedAdmin, { ...techUser, isActive: true }];
      usersServiceSpy.updateStatus.and.returnValue(of({ ...techUser, isActive: false }));

      component.toggleStatus(component.users[1]);

      expect(loadSpy).not.toHaveBeenCalled();
      expect(component.users[1].isActive).toBe(false);
    });
  });

  describe('openCreateDialog()', () => {
    it('agrega el usuario creado al array local sin recargar desde la API', () => {
      const newUser: User = { ...techUser, id: 'new-id', name: 'Nuevo Técnico', email: 'nuevo@ondra.com.ar', isActive: true };
      const loadSpy = spyOn(component, 'loadUsers').and.callThrough();
      spyOn(dialog, 'open').and.returnValue({
        afterClosed: () => of({ ...newUser, plainPassword: 'Abc123!' }),
      } as any);

      const initialCount = component.users.length;
      component.openCreateDialog();

      expect(loadSpy).not.toHaveBeenCalled();
      expect(component.users.length).toBe(initialCount + 1);
      expect(component.users.some(u => u.id === 'new-id')).toBeTrue();
    });

    it('agrega el usuario creado al FINAL del array (respetando orden createdAt ASC del servidor)', () => {
      const newUser: User = { ...techUser, id: 'new-id', name: 'Nuevo Técnico', email: 'nuevo@ondra.com.ar', isActive: true };
      spyOn(dialog, 'open').and.returnValue({
        afterClosed: () => of({ ...newUser, plainPassword: 'Abc123!' }),
      } as any);

      component.openCreateDialog();

      expect(component.users[component.users.length - 1].id).toBe('new-id');
      expect(component.users[0].id).not.toBe('new-id');
    });

    it('abre PasswordDisplayDialog aunque plainPassword sea string vacío', () => {
      const newUser: User = { ...techUser, id: 'new-id', name: 'Test', email: 'test@ondra.com.ar', isActive: true };
      let openCount = 0;
      spyOn(dialog, 'open').and.callFake(() => {
        openCount++;
        return { afterClosed: () => of(openCount === 1 ? { ...newUser, plainPassword: '' } : null) } as any;
      });

      component.openCreateDialog();

      expect(openCount).toBe(2);
    });
  });

  describe('openEditDialog()', () => {
    it('actualiza el usuario editado en el array local sin recargar desde la API', () => {
      const updatedUser: User = { ...techUser, name: 'Valen Senior', role: 'TL' };
      const loadSpy = spyOn(component, 'loadUsers').and.callThrough();
      spyOn(dialog, 'open').and.returnValue({
        afterClosed: () => of(updatedUser),
      } as any);

      component.openEditDialog(techUser);

      expect(loadSpy).not.toHaveBeenCalled();
      const stored = component.users.find(u => u.id === techUser.id);
      expect(stored?.name).toBe('Valen Senior');
      expect(stored?.role).toBe('TL');
    });
  });

  describe('resetPassword()', () => {
    it('llama resetPassword con el id del usuario', () => {
      usersServiceSpy.resetPassword.and.returnValue(of({ plainPassword: 'Test123!' }));
      spyOn(dialog, 'open').and.callThrough();
      component.resetPassword(techUser);
      expect(usersServiceSpy.resetPassword).toHaveBeenCalledWith(techUser.id);
    });

    it('abre PasswordDisplayDialogComponent con la contraseña generada', () => {
      usersServiceSpy.resetPassword.and.returnValue(of({ plainPassword: 'Test123!' }));
      const openSpy = spyOn(dialog, 'open').and.returnValue({
        afterClosed: () => of(null),
      } as any);
      component.resetPassword(techUser);
      expect(openSpy).toHaveBeenCalled();
      const call = openSpy.calls.mostRecent();
      expect(call.args[1]!.data).toEqual({ name: techUser.name, plainPassword: 'Test123!' });
    });
  });

  describe('revokeSessions()', () => {
    it('pide confirmación con intent warn y no hace nada si se cancela', () => {
      const open = spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(false) } as any);

      component.revokeSessions(techUser);

      expect((open.calls.mostRecent().args[1] as any).data.intent).toBe('warn');
      expect(usersServiceSpy.revokeSessions).not.toHaveBeenCalled();
    });

    it('confirmado: llama al servicio y avisa con toast ok', () => {
      spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
      const toast = TestBed.inject(ToastService);
      spyOn(toast, 'ok');
      usersServiceSpy.revokeSessions.and.returnValue(of(undefined));

      component.revokeSessions(techUser);

      expect(usersServiceSpy.revokeSessions).toHaveBeenCalledWith(techUser.id);
      expect(toast.ok).toHaveBeenCalledWith('Sesiones cerradas · Valen Técnico');
    });

    it('error: toast con el mensaje del backend', () => {
      spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
      const toast = TestBed.inject(ToastService);
      spyOn(toast, 'error');
      usersServiceSpy.revokeSessions.and.returnValue(throwError(() => ({ error: { message: 'Usuario no encontrado' } })));

      component.revokeSessions(techUser);

      expect(toast.error).toHaveBeenCalledWith('Usuario no encontrado');
    });
  });

  describe('deleteUser()', () => {
    it('no elimina si se cancela el diálogo de confirmación', () => {
      spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(false) } as any);

      component.deleteUser(techUser);

      expect(usersServiceSpy.remove).not.toHaveBeenCalled();
    });

    it('llama a usersService.remove cuando se confirma', () => {
      spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
      usersServiceSpy.remove.and.returnValue(of({ ok: true }));

      component.deleteUser(techUser);

      expect(usersServiceSpy.remove).toHaveBeenCalledWith(techUser.id);
    });

    it('quita el usuario del array local sin recargar desde la API', () => {
      spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
      usersServiceSpy.remove.and.returnValue(of({ ok: true }));
      component.users = [seedAdmin, techUser];

      component.deleteUser(techUser);

      expect(component.users).toEqual([seedAdmin]);
      expect(usersServiceSpy.getAll).toHaveBeenCalledTimes(1); // solo la carga inicial
    });

    it('muestra el mensaje de error del backend si la eliminación falla', () => {
      spyOn(dialog, 'open').and.returnValue({ afterClosed: () => of(true) } as any);
      usersServiceSpy.remove.and.returnValue(
        throwError(() => ({ error: { message: 'Este usuario tiene un perfil técnico vinculado.' } })),
      );
      const snackSpy = spyOn(TestBed.inject(ToastService), 'error');

      component.deleteUser(techUser);

      expect(snackSpy).toHaveBeenCalledWith('Este usuario tiene un perfil técnico vinculado.');
    });
  });
});
