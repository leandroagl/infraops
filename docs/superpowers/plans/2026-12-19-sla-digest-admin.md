# Resumen SLA — config en Admin · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pantalla Admin → Automatización → "Resumen SLA" (on/off, hora, días, equipos) y resumen que cubre Soporte técnico, Mantenimientos y Laboratorio.

**Architecture:** Módulo nuevo `backend/src/sla-digest/` (entity + settings service + controller + el `SlaDigestService` movido desde `integrations/odoo/`). Cron cada 15 min que decide con una función pura si toca enviar. El alcance de tickets sale de `OdooDashboardService.resolveTicketScopeFor(teamIds, doneStageNames)`, extraído del actual `resolveTicketScope()`. Front: componente de Admin con formato `dr-*`.

**Tech Stack:** NestJS · TypeORM · PostgreSQL · Jest (back) · Angular + Material · Karma/Jasmine (front).

**Spec:** `docs/superpowers/specs/2026-12-19-sla-digest-admin-design.md`

**Branch:** `feature/sla-digest-admin` desde `develop`.

## Global Constraints

- Zona horaria: `America/Argentina/Buenos_Aires` (UTC-3 fijo; usar los helpers de `sla-digest.format.ts`).
- `send_time` en formato `HH:MM`, minutos solo `00` o `30`. `weekdays` ISO 1=lunes … 7=domingo. Defaults: `09:00`, `{1,2,3,4,5}`, `enabled=true`.
- "Enviar ahora" solo si `process.env.NODE_ENV === 'development'` (si no, 403). Front: solo si `!environment.production && sendNowAvailable`.
- Endpoints solo `ADMIN`, con `AuditConfigChangeInterceptor`.
- `SLA_DIGEST_ENABLED` desaparece del código, `.env.example` y la documentación.
- El dashboard de la tele mantiene exactamente su alcance actual.
- Angular: sin standalone, solo Material, `appearance="outline"`, toasts por `ToastService`, sin `mat-table` en Admin.
- Código en inglés, commits en español. TDD.

## Review Focus

1. **Backend reiniciado después de la hora** (ej. 9:05 con hora 9:00): tiene que enviar ese mismo día, una sola vez → test en Task 2 (`shouldSendNow` con 09:05 y `lastSentOn` de ayer → true).
2. **Dos corridas solapadas del cron** (envío lento > 15 min): no debe duplicarse → Task 3 graba `lastSentOn` antes de `sendDigests` (test de orden de llamadas).
3. **Sin equipos configurados** (Odoo no devolvió ninguno de los 3 nombres): no envía ni rompe, y avisa en la pantalla → tests en Task 3 (cron) y Task 5 (aviso).
4. **Equipos con distinto nombre de etapa "hecho"** (Solved / Hecho): ningún ticket resuelto debe aparecer → Task 1 (`doneStageNames` con ambos nombres excluye las dos etapas).
5. **Producción sin `NODE_ENV` seteado**: "Enviar ahora" tiene que quedar bloqueado → Task 4 (`NODE_ENV` undefined → 403).

---

### Task 1: Alcance de tickets parametrizable

**Files:**
- Modify: `backend/src/integrations/odoo/odoo-dashboard.service.ts` (`resolveTicketScope` ~l.80, `resolveAllStageData` ~l.271)
- Test: `backend/src/integrations/odoo/odoo-dashboard.service.spec.ts`

**Interfaces:**
- Produces: `resolveTicketScopeFor(teamIds: number[], doneStageNames: string[]): Promise<OdooTicketScope>`. `resolveTicketScope()` se mantiene con la misma firma y comportamiento, y delega en la nueva.

- [ ] **Step 1: Tests que fallan**
  - `resolveTicketScopeFor([1,2,3], ['Solved','Hecho'])` → `helpdesk.stage` se consulta con `[['team_ids','in',[1,2,3]]]`; con etapas `{10,'Solved'}`, `{11,'Hecho'}`, `{12,'Nuevo'}`, `doneStageIds` = `[10,11]`; `excludedFromOpen` incluye 10 y 11; `teamIds` = `[1,2,3]`.
  - Los tests existentes de `resolveTicketScope` siguen pasando sin cambios.
- [ ] **Step 2:** `cd backend && npx jest odoo-dashboard.service` → FAIL (`resolveTicketScopeFor is not a function`).
- [ ] **Step 3:** Implementar. `resolveAllStageData(teamIds, doneStageNames: string[])` filtra con `doneStageNames.includes(s.name)`. `resolveTicketScope()` arma `[doneStageName]` como hoy y llama a la nueva.
- [ ] **Step 4:** `npx jest odoo-dashboard.service` → PASS.
- [ ] **Step 5:** Commit `refactor(odoo): alcance de tickets parametrizable por equipos`.

### Task 2: Settings (tabla, servicio, decisión de envío)

**Files:**
- Create: `backend/src/sla-digest/sla-digest-settings.entity.ts`, `backend/src/sla-digest/sla-digest-settings.service.ts`, `backend/src/sla-digest/sla-digest-schedule.ts`, `backend/src/sla-digest/sla-digest.module.ts`
- Create: `backend/src/migrations/1794500000000-SlaDigestSettings.ts`
- Test: `backend/src/sla-digest/sla-digest-schedule.spec.ts`, `backend/src/sla-digest/sla-digest-settings.service.spec.ts`
- Modify: `backend/src/app.module.ts` (importar `SlaDigestModule`), `backend/src/integrations/odoo/odoo-integration.module.ts` (exportar `OdooSystemRpcService`)

**Interfaces:**
- Entity `SlaDigestSettings` en la tabla `sla_digest_settings`: `id int PK` (siempre 1), `enabled bool default true`, `sendTime varchar(5) default '09:00'` (columna `send_time`), `weekdays int[] default '{1,2,3,4,5}'`, `teamIds int[] default '{}'` (`team_ids`), `teamsInitialized bool default false` (`teams_initialized`), `lastSentOn date null` (`last_sent_on`, string `YYYY-MM-DD`), `updatedAt`. La migración crea la tabla e inserta la fila `id=1`.
- `export interface SlaDigestConfig { enabled: boolean; sendTime: string; weekdays: number[]; teamIds: number[]; lastSentOn: string | null }`
- `shouldSendNow(cfg: SlaDigestConfig, now: Date): boolean` y `localDateKey(now: Date): string` en `sla-digest-schedule.ts` (usa `toLocal` de `sla-digest.format.ts`; exportarlo si hace falta).
- `SlaDigestSettingsService`:
  - `get(): Promise<SlaDigestConfig>`: si `teamIds` está vacío y nunca se inicializó, resuelve los defaults por nombre y los guarda.
  - `update(patch: Partial<Pick<SlaDigestConfig,'enabled'|'sendTime'|'weekdays'|'teamIds'>>): Promise<SlaDigestConfig>`
  - `markSent(dateKey: string): Promise<void>`
- **Defaults de equipos:** `helpdesk.team` `search_read` con fields `['id','name']`. Se eligen los ids cuyo nombre normalizado (minúsculas, sin acentos) contiene `soporte`, `mantenimiento` o `laboratorio`. Para que "vacío a propósito" no se vuelva a rellenar, agregar la columna `teams_initialized bool default false`. Si Odoo falla, devolver `teamIds: []` sin marcar inicializado. Confirmar los nombres reales con `npm run odoo:explore -- sample helpdesk.team` (en la sesión de diseño el script no devolvió nada).

- [ ] **Step 1: Tests que fallan de `shouldSendNow`** (todas las fechas en UTC; local = UTC-3):
  - viernes 2026-12-18 12:00Z (09:00 local), `sendTime '09:00'`, L-V, `lastSentOn null` → `true`
  - mismo, a las 11:59Z (08:59 local) → `false`
  - 12:05Z con `lastSentOn '2026-12-17'` → `true`; con `lastSentOn '2026-12-18'` → `false`
  - sábado 2026-12-19 12:00Z con L-V → `false`; con `weekdays` `[6]` → `true`
  - `enabled false` → `false`; `teamIds []` → `false`
  - 2026-12-19 02:00Z (= viernes 23:00 local), `sendTime '22:30'`, `lastSentOn '2026-12-17'` → `true` (el día local es viernes 18, no sábado)
  - `localDateKey(new Date('2026-12-19T02:00:00Z'))` → `'2026-12-18'`
- [ ] **Step 2: Tests que fallan del servicio** (repo y `OdooSystemRpcService.callKw` mockeados):
  - `get()` sin inicializar, con equipos `[{1,'Soporte Técnico'},{2,'Mantenimientos'},{3,'Laboratorio'},{4,'Ventas'}]` → `teamIds [1,2,3]` y guarda `teamsInitialized=true`.
  - `get()` ya inicializado con `teamIds []` → no llama a Odoo.
  - `get()` con Odoo caído → `teamIds []` y no marca inicializado.
  - `markSent('2026-12-18')` guarda `lastSentOn`.
- [ ] **Step 3:** `npx jest sla-digest-` → FAIL.
- [ ] **Step 4:** Implementar entity, migración, servicio, `sla-digest-schedule.ts` y el módulo (`TypeOrmModule.forFeature`, importa `OdooIntegrationModule`).
- [ ] **Step 5:** `npx jest sla-digest-` → PASS. Correr `npm run migration:run` contra la DB local y verificar la fila con `select * from sla_digest_settings`.
- [ ] **Step 6:** Commit `feat(sla-digest): config persistente del resumen diario`.

### Task 3: Mover `SlaDigestService` al módulo y nuevo disparo

**Files:**
- Move (`git mv`): `backend/src/integrations/odoo/sla-digest.service.ts` → `backend/src/sla-digest/sla-digest.service.ts`; ídem `sla-digest.format.ts` y ambos specs.
- Modify: `backend/src/integrations/odoo/odoo-integration.module.ts` (sacar `SlaDigestService` de providers), `backend/src/sla-digest/sla-digest.module.ts`, `backend/.env.example` (si figura `SLA_DIGEST_ENABLED`)
- Test: `backend/src/sla-digest/sla-digest.service.spec.ts`

**Interfaces:**
- Consumes: `SlaDigestSettingsService.get/markSent`, `shouldSendNow`, `localDateKey` (Task 2) y `resolveTicketScopeFor` (Task 1).
- Produces: `sendDigests(now?: Date, teamIds?: number[]): Promise<{ sent: number; failed: number; mailed: number }>`. Si no recibe `teamIds`, los toma de la config. `runScheduled(now = new Date()): Promise<void>`, decorado con `@Cron('*/15 * * * *', { timeZone })` en lugar de `runDaily`.
- `doneStageNames` = `[cfg.stageDoneName, cfg.supportStageDoneName]` de `getOdooConfigDecrypted()`, sin vacíos ni repetidos.

- [ ] **Step 1: Tests que fallan**
  - `runScheduled` con `shouldSendNow` true → `markSent(localDateKey(now))` se llama **antes** que la búsqueda de tickets (verificar el orden con `mock.invocationCallOrder`).
  - `runScheduled` con config apagada → no hay búsqueda de tickets ni `markSent`.
  - `runScheduled` con `teamIds []` → no envía, loguea warn.
  - `sendDigests` usa `resolveTicketScopeFor(cfg.teamIds, ['Hecho','Solved'])` y el dominio lleva `['team_id','in',[1,2,3]]`.
  - Si `sendDigests` tira error, `runScheduled` loguea y no propaga (`lastSentOn` queda en hoy: no reintenta).
  - Los tests existentes de armado, chat y mail se adaptan al mock nuevo, sin cambiar lo que verifican. Borrar el test del env var.
- [ ] **Step 2:** `npx jest sla-digest` → FAIL.
- [ ] **Step 3:** Implementar. Quitar la lectura de `SLA_DIGEST_ENABLED`.
- [ ] **Step 4:** `npx jest sla-digest odoo` → PASS. `npx tsc --noEmit -p tsconfig.json` sin errores.
- [ ] **Step 5:** Commit `feat(sla-digest): disparo según config y equipos propios`.

### Task 4: Endpoints de config

**Files:**
- Create: `backend/src/sla-digest/sla-digest.controller.ts`, `backend/src/sla-digest/dto/patch-sla-digest-config.dto.ts`
- Test: `backend/src/sla-digest/sla-digest.controller.spec.ts`, `backend/src/sla-digest/dto/patch-sla-digest-config.dto.spec.ts`

**Interfaces:**
- `@Controller('sla-digest')`, `@UseGuards(JwtAuthGuard, RolesGuard)`, `@Roles(UserRole.ADMIN)`, `@UseInterceptors(AuditConfigChangeInterceptor)`.
  - `GET config` → `SlaDigestConfig & { sendNowAvailable: boolean }`
  - `PATCH config` (body `PatchSlaDigestConfigDto`) → lo mismo
  - `POST send-now` (`@HttpCode(200)`) → `{ sent, failed, mailed }`; `ForbiddenException('Solo disponible en desarrollo')` si `NODE_ENV !== 'development'`. No llama a `markSent`.
- DTO (todos opcionales): `enabled` `@IsBoolean`; `sendTime` `@Matches(/^([01]\d|2[0-3]):(00|30)$/)`; `weekdays` `@IsArray @ArrayUnique @IsInt({each}) @Min(1,{each}) @Max(7,{each})`; `teamIds` `@IsArray @ArrayUnique @IsInt({each})`.

- [ ] **Step 1: Tests que fallan**
  - DTO: `'09:30'` válido; `'09:15'`, `'24:00'` y `'9:00'` inválidos; `weekdays [0]` y `[8]` inválidos.
  - Controller: `sendNowAvailable` true con `NODE_ENV='development'`, false con `'production'` y con undefined.
  - `send-now` con `'production'` → `ForbiddenException`; con undefined → `ForbiddenException`; con `'development'` → devuelve el resultado de `sendDigests()`.
- [ ] **Step 2:** `npx jest sla-digest.controller patch-sla-digest` → FAIL.
- [ ] **Step 3:** Implementar. La lógica de `sendNowAvailable` va en el servicio (`isSendNowAvailable()`), no en el controller.
- [ ] **Step 4:** PASS + `npx jest` completo del backend en verde.
- [ ] **Step 5:** Commit `feat(sla-digest): endpoints de config y enviar ahora en desarrollo`.

### Task 5: Pantalla Admin → Resumen SLA

**Files:**
- Create: `frontend/src/app/core/services/sla-digest.service.ts` (+ `.spec.ts`)
- Create: `frontend/src/app/features/admin/sla-digest-config/sla-digest-config.component.{ts,html,scss,spec.ts}`
- Modify: `frontend/src/app/features/admin/admin-routing.module.ts` (`{ path: 'resumen-sla', component: SlaDigestConfigComponent }`), `frontend/src/app/features/admin/admin.module.ts` (declarar e importar `MatSlideToggleModule`/`MatChipsModule` si no están), `frontend/src/app/features/admin/admin-layout/admin-layout.component.ts` (Automatización: `{ path: '/admin/resumen-sla', label: 'Resumen SLA' }` después de Monitoreo) y su spec (labels esperados)

**Interfaces:**
- Consumes: `GET/PATCH /sla-digest/config` y `POST /sla-digest/send-now` (Task 4); `IntegrationConfigService.getHelpdeskTeams()`.
- `SlaDigestService` (front): `getConfig(): Observable<SlaDigestConfigDto>`, `updateConfig(patch): Observable<SlaDigestConfigDto>`, `sendNow(): Observable<{ sent: number; failed: number; mailed: number }>`.
- Componente (referencia visual: `notifications-config` y `_rules-layout.scss`): header `dr-*` con título "Resumen SLA" y subtítulo "Resumen diario de tickets vencidos y por vencer, por chat de Odoo". Banda resumen: estado (Encendido/Apagado) · "Próximo: L-V 09:00" · "Último envío: dd/mm/yyyy" o "Sin envíos". Card `.dr-group` con:
  - toggle (`mat-slide-toggle`, guardado inmediato y optimista; si falla, revierte + `toast.error`)
  - `mat-select` de hora con 48 opciones `00:00`…`23:30`
  - chips de días L M X J V S D (`mat-chip-listbox multiple`)
  - multi-select de equipos
  - "Guardar" (`mat-flat-button color="primary"`), deshabilitado sin cambios o sin días/equipos
  - `.dlg-callout--warn` "Elegí al menos un equipo" si `teamIds` está vacío
  - "Enviar ahora" (`mat-stroked-button`, spinner + "Enviando…") solo si `showSendNow = !environment.production && cfg.sendNowAvailable`. Toast: `ok` con `N chats · M mails` si `failed === 0`; `warn` con los fallidos si `failed > 0`; `error` con `err.error?.message`.

- [ ] **Step 1: Tests que fallan** (mocks de `SlaDigestService`, `IntegrationConfigService` y `ToastService`; `NoopAnimationsModule` + módulos Material):
  - renderiza la hora y los equipos tildados según la config
  - cambiar el toggle llama a `updateConfig({ enabled: false })`; si falla, el toggle vuelve a `true` y llama a `toast.error`
  - "Guardar" envía `{ sendTime, weekdays, teamIds }`
  - con `teamIds []` muestra el aviso y "Guardar" queda deshabilitado
  - "Enviar ahora" no se renderiza con `sendNowAvailable false`; se renderiza con `true` (en el test `environment.production` es false); click → `sendNow` + `toast.ok`
  - admin-layout spec: Automatización = `['Mantenimientos','Monitoreo','Resumen SLA']`
- [ ] **Step 2:** `cd frontend && npx ng test --watch=false --include="src/app/features/admin/{sla-digest-config,admin-layout}/**/*.spec.ts" --include="src/app/core/services/sla-digest.service.spec.ts"` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mismo comando → PASS. Después, la suite completa del front en verde.
- [ ] **Step 5:** Commit `feat(admin): pantalla Resumen SLA`.

### Task 6: Documentación

**Files:**
- Modify: `CLAUDE.md` (fila Odoo de Integraciones: sacar `SLA_DIGEST_ENABLED`, sumar la config en Admin → Automatización → Resumen SLA y la tabla `sla_digest_settings`; agregar el ítem en la lista de `/admin`), `frontend/src/assets/docs/05-notificaciones.md` (equipos incluidos, hora y días configurables por Admin), página de Admin del manual en `frontend/src/assets/docs/` si existe, `docs/superpowers/specs/2026-12-18-sla-daily-digest-design.md` (nota: la config en Admin ya está hecha, ver v2)

- [ ] **Step 1:** Editar. No documentar detalles menores de UI.
- [ ] **Step 2:** Commit `docs: config del resumen SLA en Admin`.
