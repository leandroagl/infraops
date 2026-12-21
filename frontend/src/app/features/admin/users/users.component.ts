import { Component, DestroyRef, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog } from '@angular/material/dialog';
import { User } from '../../../core/models/user.models';
import { UserRole } from '../../../core/models/auth.models';
import { UsersService } from '../../../core/services/users.service';
import { AuthService } from '../../../core/services/auth.service';
import { UserFormDialogComponent } from './user-form-dialog/user-form-dialog.component';
import { PasswordDisplayDialogComponent } from './password-display-dialog/password-display-dialog.component';
import { ConfirmDialogComponent } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { ToastService } from '../../../shared/components/toast/toast.service';
import { matchesSearch } from '../../../shared/utils/search';
import { listHost, listItem } from '../../../shared/animations/motion';

const SEED_ADMIN_EMAIL = 'admininfraops@ondra.com.ar';

/** Admin → Usuarios: una card con una fila por usuario, formato dr-* (ver _admin-list). */
@Component({
    selector: 'app-users',
    templateUrl: './users.component.html',
    styleUrl: './users.component.scss',
    animations: [listHost, listItem],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class UsersComponent implements OnInit {
  users: User[] = [];
  loading = false;
  error = '';
  search = '';

  private readonly currentUserId: string;
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private usersService: UsersService,
    private authService: AuthService,
    private dialog: MatDialog,
    private toast: ToastService,
  ) {
    this.currentUserId = this.authService.getCurrentUser()?.id ?? '';
  }

  get filtered(): User[] {
    return this.users.filter(u => matchesSearch(this.search, u.name, u.email, this.roleLabel(u.role)));
  }

  get summary() {
    const active = this.users.filter(u => u.isActive).length;
    return { total: this.users.length, active, inactive: this.users.length - active };
  }

  trackUser = (_: number, u: User): string => u.id;

  ngOnInit(): void {
    this.loadUsers();
  }

  loadUsers(): void {
    this.loading = true;
    this.error = '';
    this.usersService.getAll().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: users => {
        this.users = users;
        this.loading = false;
      },
      error: () => {
        this.error = 'No se pudieron cargar los usuarios.';
        this.loading = false;
      },
    });
  }

  isSeedAdmin(user: User): boolean {
    return user.email === SEED_ADMIN_EMAIL;
  }

  isCurrentUser(user: User): boolean {
    return !!this.currentUserId && user.id === this.currentUserId;
  }

  roleBadgeClass(role: UserRole): string {
    const map: Record<UserRole, string> = {
      ADMIN:       'badge--accent',
      TL:          'badge--srv',
      COORDINATOR: 'badge--purple',
      TECHNICIAN:  'badge--neutral',
      DISPLAY:     'badge--neutral',
    };
    return map[role];
  }

  roleLabel(role: UserRole): string {
    const labels: Record<UserRole, string> = {
      ADMIN:       'Admin',
      TL:          'Team Lead',
      COORDINATOR: 'Coordinador',
      TECHNICIAN:  'Técnico',
      DISPLAY:     'Pantalla',
    };
    return labels[role];
  }

  openCreateDialog(): void {
    const ref = this.dialog.open(UserFormDialogComponent, {
      data: { mode: 'create' },
      panelClass: 'dlg-md', maxWidth: '92vw',
    });
    ref.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (!result) return;
      const { plainPassword, ...newUser } = result;
      this.users = [...this.users, newUser as User];
      if (plainPassword != null) {
        this.dialog.open(PasswordDisplayDialogComponent, {
          data: { name: result.name, plainPassword },
          panelClass: 'dlg-sm', maxWidth: '92vw',
        });
      }
    });
  }

  openEditDialog(user: User): void {
    this.dialog
      .open(UserFormDialogComponent, { data: { mode: 'edit', user }, panelClass: 'dlg-md', maxWidth: '92vw' })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(updated => {
        if (!updated) return;
        const idx = this.users.findIndex(u => u.id === updated.id);
        if (idx !== -1) this.users[idx] = { ...this.users[idx], ...updated };
      });
  }

  toggleStatus(user: User): void {
    this.usersService.updateStatus(user.id, !user.isActive).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updated => {
        const idx = this.users.findIndex(u => u.id === user.id);
        if (idx !== -1) this.users[idx] = { ...this.users[idx], isActive: updated.isActive };
      },
      error: () =>
        this.toast.error('No se pudo actualizar el estado.'),
    });
  }

  deleteUser(user: User): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Eliminar usuario',
        message: `¿Estás seguro de que querés eliminar a ${user.name}? Esta acción no se puede deshacer.`,
      },
      panelClass: 'dlg-sm', maxWidth: '92vw',
    });
    ref.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (!confirmed) return;
      this.usersService.remove(user.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.users = this.users.filter(u => u.id !== user.id);
        },
        error: err =>
          this.toast.error(err.error?.message ?? 'No se pudo eliminar el usuario.'),
      });
    });
  }

  unlock(user: User): void {
    this.usersService.unlock(user.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: updated => {
        const idx = this.users.findIndex(u => u.id === user.id);
        if (idx !== -1) this.users[idx] = { ...this.users[idx], lockedUntil: updated.lockedUntil ?? null };
        this.toast.ok(`Cuenta desbloqueada · ${user.name}`);
      },
      error: err =>
        this.toast.error(err.error?.message ?? 'No se pudo desbloquear la cuenta.'),
    });
  }

  revokeSessions(user: User): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Cerrar sesiones',
        message: `${user.name} va a tener que volver a iniciar sesión en todos sus dispositivos (incluida una tele, si es una pantalla).`,
        confirmLabel: 'Cerrar sesiones',
        intent: 'warn',
      },
      panelClass: 'dlg-sm', maxWidth: '92vw',
    });
    ref.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(confirmed => {
      if (!confirmed) return;
      this.usersService.revokeSessions(user.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => this.toast.ok(`Sesiones cerradas · ${user.name}`),
        error: err => this.toast.error(err.error?.message ?? 'No se pudieron cerrar las sesiones.'),
      });
    });
  }

  lockedUntilLabel(iso: string): string {
    const d = new Date(iso);
    const pad = (n: number): string => String(n).padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  resetPassword(user: User): void {
    this.usersService.resetPassword(user.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res =>
        this.dialog.open(PasswordDisplayDialogComponent, {
          data: { name: user.name, plainPassword: res.plainPassword },
          panelClass: 'dlg-sm', maxWidth: '92vw',
        }),
      error: () =>
        this.toast.error('No se pudo resetear la contraseña.'),
    });
  }
}
