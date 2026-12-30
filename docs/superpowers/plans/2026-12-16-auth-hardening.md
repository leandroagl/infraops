# Auth hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Portar a InfraOps el esquema de seguridad de ondra-monitor: rate limiting, bloqueo progresivo, anti-enumeración, auditoría con vista Admin y sesión access (memoria) + refresh (cookie HttpOnly).

**Architecture:** Backend NestJS: `ThrottlerModule` global, lógica de bloqueo en `AuthService`, módulo nuevo `audit/` (entidad + service fire-and-forget + endpoints de consulta), entidad `RefreshToken` + `RefreshTokensService` en `auth/`. Frontend Angular: access token en memoria, `APP_INITIALIZER` que refresca al arrancar, interceptor con refresh single-flight, vista Admin → Acceso → Auditoría.

**Tech Stack:** NestJS 11, TypeORM/Postgres, `@nestjs/throttler`, `helmet`, `cookie-parser`, Jest + supertest; Angular 19 + Material, Karma/Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-16-auth-hardening-design.md`

## Global Constraints

- TDD: test antes que implementación. Backend `cd backend && npx jest <path>`; frontend `cd frontend && npx ng test --watch=false --include=<path>`.
- Un branch por paso desde `develop`; al cerrar el paso: suite completa verde, merge `--no-ff` a `develop` y push. Nada a `main`.
- Commits en español, con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Migraciones TypeORM a mano en `backend/src/migrations/<ts>-<Name>.ts` (timestamps desde `1794100000000`, +100000000 por migración), `synchronize: false`.
- Columnas nuevas en snake_case con `name:` explícito en la entidad.
- Mensajes al usuario en español. Login fallido siempre `'Credenciales inválidas'` (no revelar si el email existe).
- Frontend: solo Angular Material, `ToastService` (nunca `MatSnackBar`), popups con `app-dialog-shell`, Admin con formato `dr-*` + `_admin-list.scss`, sin `mat-table` en pantallas Admin.
- Umbrales: bloqueo a los **10** fallos; duración **5 min / 15 min / 60 min** según `lock_count` 0 / 1 / ≥2; `remainingAttempts` solo si quedan **< 5**.
- Rate limits: login **10 / 10 min**, refresh **60 / 15 min**, global **`THROTTLE_GLOBAL_LIMIT` (default 1000) / 15 min** (ver nota en Task 2).
- Access **15m** (`JWT_ACCESS_EXPIRES_IN`), refresh **7d** (`JWT_REFRESH_EXPIRES_IN`), DISPLAY refresh sin vencimiento; rota si quedan **< 24 h**; gracia de **30 s** para tokens recién rotados.
- IPs sospechosas: **≥ 3** `LOGIN_FAILED` por IP en **10 min**. CSV tope **10 000** filas; celdas que empiezan con `= + - @` prefijadas con `'`.

## Review Focus

1. **Email con mayúsculas/espacios** (`' Lea@Ondra.com.ar'`): login y bloqueo deben resolver al mismo usuario → normalizar `trim().toLowerCase()` en login (test en Task 4).
2. **Dos pestañas refrescando a la vez en la ventana de rotación**: la segunda no debe recibir 401 → gracia 30 s (test en Task 12).
3. **DISPLAY con refresh sin vencimiento**: nunca rota ni expira; se corta solo desactivando o con "Revocar sesión" (test en Task 12 y Task 14).
4. **Fallo al insertar en `audit_logs`**: el login/ABM responde igual (test en Task 7).
5. **Rate limit global compartido detrás de nginx**: sin `trust proxy` todos comparten la IP del contenedor nginx → un usuario polleando bloquea a todos. `trust proxy` en prod + límite global alto (test en Task 2 verifica `set('trust proxy', 1)` en prod).

---

## Paso 1 — branch `fix/auth-hardening-base`

### Task 1: Validación de env al arrancar

**Files:**
- Create: `backend/src/common/config/env.validation.ts`
- Test: `backend/src/common/config/env.validation.spec.ts`
- Modify: `backend/src/main.ts`, `backend/.env.example`

**Interfaces:**
- Produces: `validateEnv(env: NodeJS.ProcessEnv): void` — tira `Error` con mensaje en español si falla.

- [ ] **Step 1: Tests**
  - `'falla si JWT_SECRET falta'` → `toThrow(/JWT_SECRET/)`
  - `'falla si JWT_SECRET tiene menos de 32 caracteres'`
  - `'falla si JWT_SECRET es el placeholder de .env.example'` (`changeme_usa_una_cadena_larga_y_aleatoria`)
  - `'falla si JWT_REFRESH_SECRET falta o es corto'` (sí, ya en el paso 1: se agrega al `.env` ahora)
  - `'falla si JWT_SECRET y JWT_REFRESH_SECRET son iguales'`
  - `'pasa con dos secretos distintos de 32+ caracteres'` → `not.toThrow()`
- [ ] **Step 2:** correr, ver FAIL.
- [ ] **Step 3:** implementar; placeholders en un array `PLACEHOLDER_SECRETS`. Llamar `validateEnv(process.env)` como primera línea de `bootstrap()`. En `.env.example`: `JWT_REFRESH_SECRET=changeme_refresh_cadena_larga_y_aleatoria` (agregarlo también a `PLACEHOLDER_SECRETS`), `CORS_ORIGIN=http://localhost:4200`, `THROTTLE_GLOBAL_LIMIT=1000`.
- [ ] **Step 4:** PASS. Generar secretos reales en el `.env` local (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`) y verificar `npm run start:dev` arranca.
- [ ] **Step 5:** commit `feat(auth): validación de secretos JWT al arrancar`.

### Task 2: helmet, trust proxy, CORS, cookie-parser, throttler

**Files:**
- Create: `backend/src/common/bootstrap/configure-app.ts`, `backend/src/common/bootstrap/configure-app.spec.ts`
- Create: `backend/src/auth/auth.throttle.spec.ts`
- Modify: `backend/src/main.ts`, `backend/src/app.module.ts`, `backend/src/auth/auth.controller.ts`, `backend/package.json`

**Interfaces:**
- Produces: `configureApp(app: NestExpressApplication, env: NodeJS.ProcessEnv): void` (helmet, cookie-parser, CORS `{ origin: env.CORS_ORIGIN ?? 'http://localhost:4200', credentials: true }`, `trust proxy` 1 si `NODE_ENV==='production'`, ValidationPipe actual).
- Produces: constantes `LOGIN_THROTTLE = { default: { limit: 10, ttl: 600_000 } }`, `REFRESH_THROTTLE = { default: { limit: 60, ttl: 900_000 } }` exportadas de `backend/src/auth/auth.throttle.ts`.

- [ ] **Step 1:** `npm i helmet cookie-parser @nestjs/throttler && npm i -D @types/cookie-parser`.
- [ ] **Step 2: Tests `configure-app.spec.ts`** (app mock con `use`, `set`, `enableCors`, `useGlobalPipes` como `jest.fn`):
  - `'setea trust proxy en producción'` → `set` llamado con `('trust proxy', 1)`
  - `'no setea trust proxy fuera de producción'`
  - `'CORS toma CORS_ORIGIN con credentials'`
  - `'registra helmet y cookie-parser'` → `use` llamado 2 veces
- [ ] **Step 3: Test `auth.throttle.spec.ts`**: módulo de test con `ThrottlerModule.forRoot([{ ttl: 900_000, limit: 1000 }])`, `APP_GUARD: ThrottlerGuard`, `AuthController` con `AuthService` mock; con supertest, 10 `POST /auth/login` → no 429, el 11º → `429`.
- [ ] **Step 4:** FAIL.
- [ ] **Step 5:** implementar `configureApp`; `main.ts` lo usa. `AppModule`: `ThrottlerModule.forRoot([{ ttl: 900_000, limit: parseInt(process.env.THROTTLE_GLOBAL_LIMIT ?? '1000', 10) }])` + `{ provide: APP_GUARD, useClass: ThrottlerGuard }`. `@Throttle(LOGIN_THROTTLE)` en `login`. Mensaje 429: subclase `ThrottlerGuard` no hace falta; usar `errorMessage: 'Demasiadas solicitudes. Intentá de nuevo en unos minutos.'` en `forRoot`.
  - Nota: el spec decía 200 global (valor de ondra-monitor); InfraOps pollea notificaciones y Monitoreo, así que default 1000, configurable.
- [ ] **Step 6:** PASS + `npx jest` completo verde.
- [ ] **Step 7:** README: sección variables (`CORS_ORIGIN`, `JWT_REFRESH_SECRET`, `THROTTLE_GLOBAL_LIMIT`). Commit `feat(auth): helmet, CORS por env, trust proxy y rate limiting`. Merge del paso a `develop` + push.

---

## Paso 2 — branch `fix/auth-lockout`

### Task 3: Columnas de bloqueo

**Files:**
- Create: `backend/src/migrations/1794100000000-UserLockout.ts`
- Modify: `backend/src/users/user.entity.ts` (+ mocks de `User` en specs que lo tipan completo: `grep -rl "avatarPath: null" backend/src`)

**Interfaces:**
- Produces: `User.failedAttempts: number` (`failed_attempts int default 0`), `User.lockedUntil: Date | null` (`locked_until timestamptz null`), `User.lockCount: number` (`lock_count int default 0`).

- [ ] **Step 1:** migración up/down (ADD/DROP COLUMN). Entidad. Actualizar mocks.
- [ ] **Step 2:** `npx tsc --noEmit -p backend` limpio, `npm run migration:run` (o el script equivalente de `package.json`) OK contra la DB local.
- [ ] **Step 3:** commit `feat(users): columnas de bloqueo de cuenta`.

### Task 4: Login con bloqueo y anti-enumeración

**Files:**
- Modify: `backend/src/auth/auth.service.ts`, `backend/src/auth/auth.service.spec.ts`, `backend/src/auth/auth.controller.ts`
- Create: `backend/src/auth/account-locked.exception.ts`

**Interfaces:**
- Produces: `AccountLockedException extends HttpException` → status `423`, body `{ statusCode: 423, message: 'Cuenta bloqueada temporalmente', lockedUntil: string /* ISO */ }`.
- Produces: 401 por credenciales: `UnauthorizedException({ message: 'Credenciales inválidas', remainingAttempts?: number })`.
- Produces: `AuthService.login(dto: LoginDto): Promise<LoginResponseDto>` (misma firma). Para auditoría (Task 8) ambas excepciones llevan `auditUserId?: string` (id del usuario si existe).

- [ ] **Step 1: Tests (`describe('login — bloqueo')`)**; `userRepository` mock suma `createQueryBuilder` o usar `increment` + `findOne` según implementación — los tests chequean comportamiento:
  - `'normaliza el email (trim + minúsculas) antes de buscar'` → `findOne` con `{ where: { email: 'lea@ondra.com' } }` para `' Lea@Ondra.com '`
  - `'usuario inexistente: compara contra hash dummy y tira 401'` → `bcrypt.compare` llamado 1 vez, `toThrow(UnauthorizedException)`
  - `'usuario inactivo: compara contra hash dummy y tira 401'` (nunca con `user.passwordHash`)
  - `'bloqueado: tira 423 sin llamar a bcrypt'` (`lockedUntil` futuro)
  - `'bloqueo vencido: permite intentar'`
  - `'contraseña incorrecta: incrementa failed_attempts'`
  - `'9º fallo: remainingAttempts 1'`; `'5º fallo: sin remainingAttempts'` (quedan 5)
  - `'10º fallo: bloquea 5 min con lock_count 0, resetea intentos, suma lock_count, tira 423'`
  - `'10º fallo con lock_count 1 → 15 min; con lock_count 2 → 60 min'` (`jest.useFakeTimers().setSystemTime`)
  - `'login OK resetea failed_attempts y locked_until, no lock_count'`
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** implementar. `DUMMY_HASH = bcrypt.hashSync('__dummy_never_used__', 10)` a nivel módulo (en tests `bcrypt` está mockeado: exportar y usar sin depender del valor). Incremento atómico: `UPDATE users SET failed_attempts = failed_attempts + 1 WHERE id = $1 RETURNING failed_attempts, lock_count` vía `userRepository.query`. Duración por función pura `lockoutDurationMs(lockCount: number): number` exportada.
- [ ] **Step 4:** PASS. `auth.controller.spec.ts` sigue verde.
- [ ] **Step 5:** commit `feat(auth): bloqueo progresivo y login sin enumeración de usuarios`.

### Task 5: Desbloquear desde Admin (backend)

**Files:**
- Modify: `backend/src/users/users.service.ts`, `users.service.spec.ts`, `users.controller.ts`, `users.controller.spec.ts`, DTO de respuesta de usuario (donde esté `UserResponse`)

**Interfaces:**
- Produces: `POST /users/:id/unlock` (ADMIN) → `UserResponse`; `UsersService.unlock(id: string): Promise<UserResponse>` (404 si no existe).
- Produces: `UserResponse.lockedUntil: string | null` (ISO, solo si está en el futuro; si no, `null`).

- [ ] **Step 1: Tests:** `'unlock resetea failed_attempts, locked_until y lock_count'`, `'unlock de id inexistente → NotFoundException'`, `'findAll expone lockedUntil solo si es futuro'`, controller `'unlock requiere ADMIN'` (metadata de `@Roles`, mismo patrón que los specs existentes).
- [ ] **Step 2:** FAIL → **Step 3:** implementar → **Step 4:** PASS.
- [ ] **Step 5:** commit `feat(users): desbloquear cuenta desde Admin`.

### Task 6: Frontend — mensajes de login y Desbloquear

**Files:**
- Modify: componente de login (`frontend/src/app/features/auth/**/login*.ts|html` + spec), `frontend/src/app/core/services/users.service.ts` (+ spec), `frontend/src/app/features/admin/users/users.component.{ts,html,spec.ts}`, modelo de usuario admin

**Interfaces:**
- Consumes: 423 `{ lockedUntil }`, 401 `{ remainingAttempts? }`, `POST /users/:id/unlock`.
- Produces: `UsersService.unlock(id: string): Observable<AdminUser>`.

- [ ] **Step 1: Tests:** login `'423 muestra "Cuenta bloqueada hasta HH:mm"'`, `'401 con remainingAttempts muestra "Te quedan N intentos"'`, `'401 sin remainingAttempts muestra "Credenciales inválidas"'`; users `'muestra chip Bloqueado hasta HH:mm si lockedUntil'`, `'Desbloquear llama unlock, reemplaza la fila local y toast ok'` (sin recargar la lista).
- [ ] **Step 2:** FAIL → **Step 3:** implementar (chip con color `--crit`, acción en el menú de la fila) → **Step 4:** PASS.
- [ ] **Step 5:** manual `frontend/src/assets/docs/` (página de Usuarios/login): bloqueo y desbloqueo. Commit `feat(auth): avisos de bloqueo en login y desbloqueo en Usuarios`. Merge del paso + push.

---

## Paso 3 — branch `feature/audit-log`

### Task 7: Módulo audit — entidad y AuditService

**Files:**
- Create: `backend/src/audit/audit-log.entity.ts`, `audit-action.enum.ts`, `audit.service.ts`, `audit.service.spec.ts`, `audit.module.ts`, `client-ip.ts`, `client-ip.spec.ts`
- Create: `backend/src/migrations/1794200000000-AuditLogs.ts`
- Modify: `backend/src/app.module.ts`

**Interfaces:**
- Produces: `enum AuditAction { LOGIN, LOGIN_FAILED, LOGIN_LOCKED, LOGOUT, TOKEN_REUSE, PASSWORD_CHANGED, USER_CREATED, USER_UPDATED, USER_DELETED, USER_UNLOCKED, SESSION_REVOKED, INTEGRATION_CONFIG_UPDATED, AUDIT_PURGED }` (valores = nombre en string).
- Produces: `enum AuditResult { OK, UNAUTHORIZED, LOCKED, ERROR }`.
- Produces: `interface AuditEntry { userId?: string | null; email?: string | null; action: AuditAction; result: AuditResult; ip: string; detail?: Record<string, unknown> }`.
- Produces: `AuditService.log(entry: AuditEntry): void` (no async para el caller; internamente `void repo.insert(...).catch(err => logger.error(...))`).
- Produces: `getClientIp(req: Request): string` = `req.ip ?? req.socket?.remoteAddress ?? '0.0.0.0'`.
- Produces: `AuditModule` exporta `AuditService`.
- Tabla `audit_logs`: `id uuid pk`, `user_id uuid null FK users ON DELETE SET NULL`, `email varchar null`, `action varchar(40)`, `result varchar(20)`, `ip varchar(64)`, `detail jsonb null`, `created_at timestamptz default now()`; índices `created_at`, `(action, created_at)`, `ip`.

- [ ] **Step 1: Tests:** `'log inserta la entrada'`, `'log no propaga si insert rechaza'` (insert → `Promise.reject`, `expect(() => service.log(e)).not.toThrow()` y `await flushPromises()` sin unhandled), `getClientIp` usa `req.ip` y cae a `socket.remoteAddress`.
- [ ] **Step 2:** FAIL → **Step 3:** implementar + migración → **Step 4:** PASS + migración corre.
- [ ] **Step 5:** commit `feat(audit): entidad y servicio de auditoría`.

### Task 8: Auditar auth

**Files:**
- Modify: `backend/src/auth/auth.controller.ts`, `auth.controller.spec.ts`, `auth.module.ts`

**Interfaces:**
- Consumes: `AuditService.log`, `getClientIp`, `auditUserId` de las excepciones de Task 4.

- [ ] **Step 1: Tests (controller, `AuditService` mock):**
  - login OK → `LOGIN / OK` con `userId`, `email`, `ip`
  - login 401 → `LOGIN_FAILED / UNAUTHORIZED` con el email ingresado y `userId` si existe; re-tira la excepción
  - login 423 → `LOGIN_LOCKED / LOCKED`
  - logout → `LOGOUT / OK`; change-password OK → `PASSWORD_CHANGED / OK`; change-password con contraseña actual mal → `PASSWORD_CHANGED / UNAUTHORIZED`
- [ ] **Step 2:** FAIL → **Step 3:** implementar (`@Req() req: Request` en los handlers; try/catch en login que loguea y re-tira) → **Step 4:** PASS.
- [ ] **Step 5:** commit `feat(audit): registrar login, logout y cambio de contraseña`.

### Task 9: Auditar usuarios e integraciones

**Files:**
- Modify: `backend/src/users/users.controller.ts` (+ spec), `users.module.ts`, `backend/src/integration-config/integration-config.controller.ts` (+ spec), `integration-config.module.ts`

**Interfaces:**
- `detail` permitido: `{ targetUserId, targetEmail, changes: string[] }` (nombres de campo, nunca valores de contraseña/secretos) para usuarios; `{ integration: 'odoo' | 'infradoc' | ... }` para integraciones.

- [ ] **Step 1: Tests:** create → `USER_CREATED`; `PATCH :id` → `USER_UPDATED` con `changes` = claves del DTO; `PATCH :id/status` → `USER_UPDATED` con `changes: ['isActive']`; reset-password → `PASSWORD_CHANGED` con `detail.byAdmin: true`; delete → `USER_DELETED`; unlock → `USER_UNLOCKED`; cada `PATCH` de integración → `INTEGRATION_CONFIG_UPDATED` con `detail.integration` y sin el body. Todas con `userId` del actor (`@CurrentUser()`).
- [ ] **Step 2:** FAIL → **Step 3:** implementar en controllers (el service no conoce la request) → **Step 4:** PASS.
- [ ] **Step 5:** commit `feat(audit): registrar ABM de usuarios y cambios de integraciones`.

### Task 10: Endpoints de consulta, CSV y purga

**Files:**
- Create: `backend/src/audit/audit.controller.ts`, `audit.controller.spec.ts`, `audit-query.service.ts`, `audit-query.service.spec.ts`, `dto/audit-filters.dto.ts`, `audit-csv.ts`, `audit-csv.spec.ts`

**Interfaces:**
- `AuditFiltersDto { userId?: uuid; action?: AuditAction; result?: AuditResult; from?: ISO date; to?: ISO date; page = 1 (min 1); limit = 50 (1..200) }`.
- `GET /audit-logs` → `{ items: AuditLogItem[]; total: number; summary: { total: number; loginsOk: number; loginsFailed: number; activeUsers: number } }`, `AuditLogItem = { id, createdAt, action, result, email, userId, userName: string | null, ip, detail }`, orden `created_at DESC`.
- `GET /audit-logs/suspicious-ips` → `{ ip: string; attempts: number; last: string }[]` (≥3 `LOGIN_FAILED` en 10 min, máx 100).
- `GET /audit-logs/export.csv` → `text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="auditoria-YYYY-MM-DD.csv"`, columnas `fecha,accion,resultado,email,usuario,ip`.
- `DELETE /audit-logs?before=YYYY-MM-DD` → `{ deleted: number }`; registra `AUDIT_PURGED` con `detail: { before, deleted }`.
- Todo `@Roles(ADMIN)`. `toCsv(rows): string` y `escapeCsvCell(value: unknown): string` en `audit-csv.ts`.

- [ ] **Step 1: Tests:** `escapeCsvCell('=SUM(A1)')` → `"'=SUM(A1)"` entre comillas; `'+1'`, `'-1'`, `'@x'` idem; comillas dobles duplicadas. Query service: filtros arman WHERE parametrizado (sin interpolar valores), `summary` usa el mismo WHERE, paginación offset `(page-1)*limit`, CSV limita 10 000, sospechosas umbral 3 / 10 min (usar DB real no; mock de `query` y verificar SQL + params). Controller: roles ADMIN; purge sin `before` → 400; purge loguea `AUDIT_PURGED`.
- [ ] **Step 2:** FAIL → **Step 3:** implementar con QueryBuilder o SQL parametrizado → **Step 4:** PASS + `npx jest` completo.
- [ ] **Step 5:** commit `feat(audit): consulta, IPs sospechosas, export CSV y purga`. Merge del paso + push.

---

## Paso 4 — branch `feature/audit-view`

### Task 11: Vista Admin → Acceso → Auditoría

**Files:**
- Create: `frontend/src/app/core/services/audit.service.ts` (+ spec), `frontend/src/app/core/models/audit.models.ts`, `frontend/src/app/features/admin/audit/audit.component.{ts,html,scss,spec.ts}`, `frontend/src/app/shared/utils/audit-labels.ts` (+ spec)
- Modify: `admin-routing.module.ts` (`{ path: 'auditoria', component: AuditComponent }`), `admin.module.ts`, `admin-layout.component.ts` (+ spec: Acceso = Usuarios, Auditoría)

**Interfaces:**
- Consumes: endpoints de Task 10.
- Produces: `AuditService.list(filters)`, `.suspiciousIps()`, `.exportCsv(filters): Observable<Blob>`, `.purge(before: string): Observable<{ deleted: number }>`.
- Produces: `auditActionLabel(a: AuditAction): string` (ej. `LOGIN` → 'Login', `LOGIN_FAILED` → 'Login fallido', `LOGIN_LOCKED` → 'Cuenta bloqueada', `TOKEN_REUSE` → 'Reuso de sesión', `INTEGRATION_CONFIG_UPDATED` → 'Integración modificada', ...).

- [ ] **Step 1: Tests:** labels cubren todo el enum; componente: carga lista + resumen + sospechosas en init; card de IPs sospechosas solo si hay; cambiar un filtro recarga página 1; paginador; Exportar descarga blob; Purgar abre `ConfirmDialogComponent` intent `crit` y tras confirmar muestra `toast.ok('N registros eliminados')` y recarga; error → `toast.error(err.error?.message ?? ...)`; layout incluye el ítem.
- [ ] **Step 2:** FAIL → **Step 3:** implementar con header `dr-*`, banda resumen (4 KPIs), filtros `mat-form-field outline` (usuario `mat-select` desde `UsersService.findAll`, acción, resultado, `mat-date-range-input`), filas `.adm-row` (fecha mono, acción, resultado con color ok/crit/warn, email, IP mono), `mat-paginator` → **Step 4:** PASS + suite frontend completa.
- [ ] **Step 5:** manual `frontend/src/assets/docs/` (Admin → Auditoría) + CLAUDE.md (`/admin` Acceso: Usuarios, Auditoría). Commit `feat(audit): vista de auditoría en Admin`. Merge + push.

---

## Paso 5 — branch `feature/refresh-tokens`

### Task 12: Entidad RefreshToken y RefreshTokensService

**Files:**
- Create: `backend/src/auth/refresh-token.entity.ts`, `refresh-tokens.service.ts`, `refresh-tokens.service.spec.ts`, `backend/src/common/config/duration.ts` (+ spec)
- Create: `backend/src/migrations/1794300000000-RefreshTokens.ts`

**Interfaces:**
- Tabla `refresh_tokens`: `id uuid pk`, `user_id uuid FK users ON DELETE CASCADE`, `token_hash varchar(64) unique`, `expires_at timestamptz null`, `revoked_at timestamptz null`, `created_at timestamptz default now()`; índice `user_id`.
- Produces: `parseDurationMs(d: string): number` (`'15m'`, `'24h'`, `'7d'`, `'60s'`; inválido → tira).
- Produces: `RefreshTokensService`:
  - `issue(user: Pick<User,'id'|'role'>): Promise<{ token: string; expiresAt: Date | null }>` — firma JWT `{ sub }` con `JWT_REFRESH_SECRET`, sin `expiresIn` si DISPLAY; guarda sha256.
  - `rotateOrReuse(token: string): Promise<{ userId: string; token: string; expiresAt: Date | null; rotated: boolean } | { reuse: true; userId: string } | null>` — `null` = inválido/vencido/inexistente; `{reuse:true}` = revocado fuera de la gracia.
  - `revoke(token: string): Promise<void>`; `revokeAllForUser(userId: string): Promise<void>`.

- [ ] **Step 1: Tests:** `parseDurationMs`; issue guarda hash (no el token) y `expiresAt` = now+7d (null para DISPLAY); rotate: token con > 24 h → mismo token, `rotated:false`; con < 24 h → revoca el viejo, emite nuevo, `rotated:true`; DISPLAY (`expiresAt null`) nunca rota; revocado hace 10 s → devuelve el token vigente del usuario más reciente sin rotar (`rotated:false`) — gracia; revocado hace 31 s → `{reuse:true}`; firma inválida → `null`; vencido → `null`; `revokeAllForUser` solo toca los no revocados.
- [ ] **Step 2:** FAIL → **Step 3:** implementar (gracia: si `revokedAt` < 30 s, buscar el último token no revocado del usuario y devolver `{ userId, token: <el mismo que vino>, ..., rotated:false }`; la cookie del navegador ya tiene el nuevo) → **Step 4:** PASS + migración corre.
- [ ] **Step 5:** commit `feat(auth): refresh tokens con rotación y revocación`.

### Task 13: Login/refresh/logout/change-password con cookie

**Files:**
- Modify: `backend/src/auth/auth.service.ts` (+ spec), `auth.controller.ts` (+ spec), `auth.module.ts`, `auth.types.ts`
- Create: `backend/src/auth/refresh-cookie.ts` (+ spec)

**Interfaces:**
- Consumes: `RefreshTokensService` (Task 12), `AuditService`, `REFRESH_THROTTLE`.
- Produces: `setRefreshCookie(res: Response, token: string, expiresAt: Date | null, env): void` / `clearRefreshCookie(res, env)` — nombre `refresh_token`, `httpOnly`, `secure: env.COOKIE_SECURE==='true'`, `sameSite: prod ? 'strict' : 'lax'`, `path: env.COOKIE_PATH ?? '/auth'` (prod `.env`: `COOKIE_PATH=/api/auth`), `expires` solo si no es null (DISPLAY: `maxAge` 10 años para que sobreviva al cierre del navegador).
- Produces: `POST /auth/refresh` (sin `JwtAuthGuard`, `@Throttle(REFRESH_THROTTLE)`) → `LoginResponseDto` (`{ accessToken, mustChangePassword, user }`); 401 `'Sesión expirada'` + `clearRefreshCookie`.
- `AuthService.login` devuelve además `refresh: { token, expiresAt }` que el controller pone en cookie y **no** en el body.
- JwtModule `signOptions.expiresIn = process.env.JWT_ACCESS_EXPIRES_IN ?? '15m'`; se borra `DISPLAY_TOKEN_TTL`.

- [ ] **Step 1: Tests:** cookie helpers (flags por env); login setea cookie y el body no tiene el refresh; DISPLAY recibe access de 15 m (sin `expiresIn: '365d'`); refresh OK → nuevo access con `user` actual de DB (rol/activo al día); refresh usuario inactivo → 401 + cookie limpia; refresh reuse → 401 + `TOKEN_REUSE` auditado + `revokeAllForUser`; refresh sin cookie → 401; logout revoca el token de la cookie y la limpia; change-password → `revokeAllForUser` + `lastLogoutAt` + limpia cookie.
- [ ] **Step 2:** FAIL → **Step 3:** implementar (`@Res({ passthrough: true })`) → **Step 4:** PASS + `npx jest` completo.
- [ ] **Step 5:** `.env.example`: `JWT_ACCESS_EXPIRES_IN=15m`, `JWT_REFRESH_EXPIRES_IN=7d`, `COOKIE_SECURE=false`, `COOKIE_PATH=/auth`; README idem con valores de prod. Commit `feat(auth): sesión con refresh token en cookie HttpOnly`.

### Task 14: Revocar sesiones al cambiar usuario

**Files:**
- Modify: `backend/src/users/users.service.ts` (+ spec), `users.controller.ts` (+ spec), `users.module.ts`

**Interfaces:**
- Produces: `POST /users/:id/revoke-sessions` (ADMIN) → 204; audita `SESSION_REVOKED` con `detail.targetUserId`.
- `UsersService`: `updateStatus(isActive=false)`, `update` con cambio de `role`, `resetPassword`, y `revokeSessions(id)` llaman `refreshTokens.revokeAllForUser(id)` y setean `lastLogoutAt = now`.

- [ ] **Step 1: Tests:** cada uno de los cuatro casos revoca; `update` sin cambio de rol no revoca; endpoint requiere ADMIN.
- [ ] **Step 2:** FAIL → **Step 3:** implementar → **Step 4:** PASS + suite completa.
- [ ] **Step 5:** commit `feat(users): revocar sesiones al desactivar, cambiar rol o resetear contraseña`. Merge del paso + push.
  - Ojo: este merge rompe el front actual (access 15 m sin refresh) hasta el Paso 6 → **mergear Paso 5 y Paso 6 juntos a develop** (Paso 5 queda en su branch hasta que el 6 esté verde).

---

## Paso 6 — branch `feature/refresh-frontend` (desde `feature/refresh-tokens`)

### Task 15: AuthService con token en memoria + inicializador

**Files:**
- Modify: `frontend/src/app/core/services/auth.service.ts` (+ spec), `frontend/src/app/app.module.ts`, `frontend/src/app/core/guards/auth.guard.ts` (+ spec)
- Create: `frontend/src/app/core/auth-init.ts` (+ spec)

**Interfaces:**
- Produces: `AuthService.getToken(): string | null` (memoria), `refresh(): Observable<string>` (`POST /auth/refresh` `withCredentials`, actualiza token + `user` + `mustChangePassword`, devuelve el access), `logout(): void` (llama `POST /auth/logout` `withCredentials` fire-and-forget, limpia y navega a `/login`), `clearSession(): void` (limpia sin request), `isAuthenticated()` = hay token en memoria.
- Produces: `initAuth(auth: AuthService): () => Promise<void>` — borra `localStorage` `token` legado; si hay `user` guardado, `await refresh()`; error → `clearSession()` (no navega; el guard lo hará). Registrado como `APP_INITIALIZER`.
- `mustChangePassword` pasa a memoria (viene en login/refresh).

- [ ] **Step 1: Tests:** login guarda token en memoria y no en localStorage; `refresh` usa `withCredentials` y actualiza user; `initAuth` sin user no llama a refresh; con user y refresh OK → autenticado; con refresh 401 → `clearSession`, no autenticado; borra `token` legado; logout hace POST y limpia.
- [ ] **Step 2:** FAIL → **Step 3:** implementar; `login`/`changePassword` también `withCredentials` → **Step 4:** PASS.
- [ ] **Step 5:** commit `feat(auth): access token en memoria y refresh al arrancar`.

### Task 16: Interceptor con refresh single-flight

**Files:**
- Modify: `frontend/src/app/core/interceptors/jwt.interceptor.ts` (+ spec), `error.interceptor.ts` (+ spec)

**Interfaces:**
- Consumes: `AuthService.refresh`, `getToken`, `logout`, `isDisplay`.

- [ ] **Step 1: Tests (`HttpTestingController`):** 401 en `/tasks` → un `POST /auth/refresh` y reintento con el nuevo Bearer; dos 401 simultáneos → **un solo** refresh, ambos reintentan; reintento que vuelve a dar 401 → no hay segundo refresh; 401 en `/auth/login` o `/auth/refresh` → no intenta refresh; refresh falla → `logout()` salvo DISPLAY (DISPLAY: `clearSession` no, se mantiene el estado y el error sigue al dashboard que muestra "Sesión expirada"). `ErrorInterceptor` ya no hace logout en 401 (lo decide el JwtInterceptor); ajustar su spec.
- [ ] **Step 2:** FAIL → **Step 3:** implementar (campo `refresh$: Observable<string> | null` con `shareReplay(1)` + `finalize` que lo limpia) → **Step 4:** PASS.
- [ ] **Step 5:** commit `feat(auth): renovación transparente de sesión ante 401`.

### Task 17: Revocar sesión de la tele + docs + cierre

**Files:**
- Modify: `frontend/src/app/core/services/users.service.ts` (+ spec), `frontend/src/app/features/admin/users/users.component.{ts,html,spec.ts}`, `CLAUDE.md`, `README.md`, `frontend/src/assets/docs/` (Usuarios / tele), `frontend/nginx-prod.conf.template` solo si hace falta (cookies pasan por `proxy_pass` sin cambios)

**Interfaces:**
- Produces: `UsersService.revokeSessions(id: string): Observable<void>`.

- [ ] **Step 1: Tests:** acción "Cerrar sesiones" en el menú de **todas** las filas (no solo DISPLAY) → `ConfirmDialogComponent` intent `warn` → `revokeSessions` → `toast.ok('Sesiones cerradas · <nombre>')`.
- [ ] **Step 2:** FAIL → **Step 3:** implementar → **Step 4:** PASS + suite frontend y backend completas.
- [ ] **Step 5: Prueba manual (`npm start` back + front):** login; recargar página sigue logueado; esperar >15 min (o `JWT_ACCESS_EXPIRES_IN=1m`) y navegar sin salto al login; dos pestañas; logout; 10 fallos → 423; Auditoría muestra todo; DISPLAY en `/dashboard` sobrevive recarga.
- [ ] **Step 6:** CLAUDE.md: sección DISPLAY (refresh sin vencimiento, revocable con "Cerrar sesiones" o desactivando; se borra "token de 365 días"), Auth (access 15 m en memoria + refresh cookie), variables nuevas. Commit `docs(auth): sesión con refresh, bloqueo y auditoría`. Merge de `feature/refresh-tokens` y `feature/refresh-frontend` a `develop` + push. Actualizar memoria `security-hardening-plan.md` (puntos 2, 3, 4, 5, 10 hechos).
