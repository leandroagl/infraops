# Vencimientos sobre la infraestructura común de Monitoreo — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sacar la config de Vencimientos del JSON de credenciales de Odoo a una tabla propia y correr sus tickets automáticos en el cron común de Monitoreo (first-seen), retirando el cron propio, el pre-sembrado y "Tickets urgentes", sin cambiar el comportamiento visible.

**Architecture:** Módulo nuevo `expiration-settings` (tabla `expiration_type_settings` + servicio) que consumen Notifications, Monitoring y Odoo. `MonitoringAutoTicketsCron` suma la fuente `EXPIRATION`; la elegibilidad se resuelve por tipo con un resolvedor que devuelve `readActiveItems`. `expiration_tickets`, la tarea `EXPIRATION_CONTROL` y la notificación de la campana no cambian.

**Tech Stack:** NestJS · TypeORM · PostgreSQL · jest (backend) · Angular + Karma/Jasmine (frontend).

**Spec:** `docs/superpowers/specs/2026-12-15-expirations-monitoring-infra-design.md`

## Global Constraints

- TDD obligatorio: test antes que implementación. Backend `cd backend && npx jest <ruta>`; frontend `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless --include="<glob>"`.
- Código en inglés; commits y comentarios de doc en español; mensaje de commit termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Tipos: `asset_warranty | certificate | domain | software` (`ExpirationType` de `notifications/dto/expiration-item.dto.ts`).
- Default sin fila: `enabled=false`, `daysAhead = EXPIRATION_DEFAULT_THRESHOLD_DAYS` (15), sin equipo, `tagIds=[]`, textos/tiempo `null`, `autoTicketSince=null`.
- `autoTicketSince = now` cuando `enabled` pasa false→true; `null` cuando pasa a false.
- Cron de Vencimientos a las **8:00** (`'0 8 * * *'`).
- Un tipo es elegible para ticket automático solo si `enabled && helpdeskTeamId != null`.
- Elegibilidad por **tipo** (`detail.type`), no por `signalKey` (un vencido va al equipo de su tipo).
- Sin `any`; UI sin cambios de armado salvo quitar "Tickets urgentes".

## Review Focus

1. **Deploy sin alud:** primera corrida con `last_synced_at` nulo para `EXPIRATION` → `windowStartAt=null` → ningún ticket. Test en Task 3.
2. **Vencido de un tipo apagado:** un `expiration.expired` de un tipo con `enabled=false` no se ticketea aunque otro tipo esté activo. Test en Task 3.
3. **Tipo activo sin equipo** (dato migrado inconsistente): no se ticketea, no explota. Test en Task 3.
4. **Reactivar un tipo:** apagar y prender resetea `autoTicketSince` → el backlog de ese momento no se ticketea. Test en Task 1.
5. **Migración con JSON nulo o parcial:** `odoo_config.expiration_type_configs` null o con un solo tipo → la tabla queda con lo que hay y el resto usa defaults. Verificación manual en Task 1 (paso de migración).

---

### Task 1: Módulo `expiration-settings` (tabla, migración de datos, servicio)

**Files:**
- Create: `backend/src/expiration-settings/expiration-type-setting.entity.ts`
- Create: `backend/src/expiration-settings/expiration-settings.service.ts`
- Create: `backend/src/expiration-settings/expiration-settings.service.spec.ts`
- Create: `backend/src/expiration-settings/expiration-settings.module.ts`
- Create: `backend/src/migrations/1793900000000-ExpirationTypeSettings.ts`
- Modify: `backend/src/app.module.ts` (importar el módulo si las entidades se registran ahí; seguir el patrón existente)

**Interfaces:**
- Produces:
  - `ExpirationTypeSetting` entity, tabla `expiration_type_settings`: `type varchar PK`, `enabled bool default false`, `daysAhead int (days_ahead)`, `helpdeskTeamId int|null`, `tagIds int[] default {}`, `taskName text|null`, `ticketDescription text|null`, `timesheetDescription text|null`, `defaultTimeMinutes int|null`, `autoTicketSince timestamptz|null`, `updatedAt`.
  - `interface ExpirationTypeSettingsEntry { enabled: boolean; helpdeskTeamId: number|null; daysAhead: number; tagIds: number[]; taskName: string|null; ticketDescription: string|null; timesheetDescription: string|null; defaultTimeMinutes: number|null }`
  - `type ExpirationTypeSettingsView = ExpirationTypeSettingsEntry & { type: ExpirationType; autoTicketSince: Date|null }`
  - `ExpirationSettingsService.getAll(): Promise<ExpirationTypeSettingsView[]>` — siempre los 4 tipos, en el orden de `EXPIRATION_TYPES`, con defaults si falta fila.
  - `ExpirationSettingsService.get(type: ExpirationType): Promise<ExpirationTypeSettingsView>`
  - `ExpirationSettingsService.save(type: ExpirationType, entry: ExpirationTypeSettingsEntry, now?: Date): Promise<ExpirationTypeSettingsView>` — `BadRequestException` si `type` no es válido.
  - `ExpirationSettingsModule` exporta `ExpirationSettingsService`.

- [ ] **Step 1: Write failing tests** (`expiration-settings.service.spec.ts`, repo mockeado):
  - `getAll sin filas devuelve los 4 tipos con defaults` → 4 elementos, `daysAhead 15`, `enabled false`, `helpdeskTeamId null`.
  - `getAll mezcla filas existentes con defaults` → fila `domain` con `daysAhead 30` aparece; los otros con 15.
  - `save al activar setea autoTicketSince = now` → `save('domain', {...enabled:true}, now)` persiste `autoTicketSince: now`.
  - `save sin cambio de enabled conserva autoTicketSince` → fila activa con `since` previo; guardar `daysAhead` nuevo mantiene `since`.
  - `save al desactivar pone autoTicketSince en null`.
  - `apagar y prender resetea autoTicketSince` → dos saves, el segundo deja `autoTicketSince` = segundo `now`.
  - `save con tipo inválido lanza BadRequestException`.
- [ ] **Step 2:** `cd backend && npx jest src/expiration-settings` → FAIL (módulo no existe).
- [ ] **Step 3:** Implementar entidad, servicio y módulo (`TypeOrmModule.forFeature([ExpirationTypeSetting])`). Las validaciones de campos (enteros ≥1, arrays) quedan en el DTO del controller (Task 2), no acá.
- [ ] **Step 4:** Migración `ExpirationTypeSettings1793900000000`: `up` crea la tabla y copia desde `odoo_config.expiration_type_configs` con `jsonb_each` (una fila por clave), `auto_ticket_since = now()` donde `enabled = true`; si el JSON es null no inserta nada. `down` borra la tabla. **No** dropea columnas de `odoo_config` (eso es Task 4).
- [ ] **Step 5:** `npx jest src/expiration-settings` → PASS. `npm run build` sin errores. Correr la migración contra la DB local y verificar con un `SELECT * FROM expiration_type_settings` que los tipos activos tienen `auto_ticket_since` y que los valores coinciden con el JSON.
- [ ] **Step 6: Commit** `feat(vencimientos): tabla expiration_type_settings con la config por tipo`

### Task 2: Consumidores leen de `expiration-settings` + endpoints de config

**Files:**
- Modify: `backend/src/notifications/notifications-config.controller.ts` (+ `.spec.ts`)
- Modify: `backend/src/notifications/expiration-tickets.service.ts` (+ `.spec.ts`) — `createTicketForItem`, `getExpirationByTaskId`
- Modify: `backend/src/notifications/notifications.module.ts`
- Modify: `backend/src/integrations/odoo/odoo.service.ts` (+ `.spec.ts`) — `resolveTimesheetDescription`
- Modify: `backend/src/integrations/odoo/odoo-integration.module.ts`
- Modify: `backend/src/monitoring/monitoring.service.ts` (+ `.spec.ts`) — `readExpirations`
- Modify: `backend/src/monitoring/monitoring.module.ts`

**Interfaces:**
- Consumes: `ExpirationSettingsService.getAll/get/save` (Task 1).
- Produces:
  - `GET /notifications/config` (ADMIN) → `ExpirationTypeSettingsView[]`.
  - `PATCH /notifications/config/:type` (ADMIN), body `ExpirationTypeConfigEntryDto` (se mueve de `integration-config/dto/odoo-config.dto.ts` a `notifications/dto/expiration-type-config-entry.dto.ts`) → `ExpirationTypeSettingsView`.

- [ ] **Step 1: Failing tests:**
  - controller: `GET config delega en getAll`; `PATCH :type delega en save(type, dto) y devuelve la fila`; guard `@Roles(ADMIN)` sigue aplicado.
  - `createTicketForItem usa equipo y tags del tipo desde ExpirationSettingsService`; `sin equipo en el tipo cae al supportHelpdeskTeamId`.
  - `getExpirationByTaskId toma defaultTimeMinutes del tipo desde ExpirationSettingsService`.
  - odoo: `resolveTimesheetDescription(EXPIRATION_CONTROL, 'domain') usa timesheetDescription del tipo; vacío → TIMESHEET_DESCRIPTION_DEFAULT`.
  - monitoring: `readExpirations usa daysAhead de cada tipo como umbral` (dominio 30 → ítem a 20 días es WARN; garantía default 15 → ítem a 20 días es UPCOMING).
- [ ] **Step 2:** `npx jest src/notifications src/integrations/odoo src/monitoring` → FAIL.
- [ ] **Step 3:** Reemplazar cada lectura de `expirationsTypeConfigs` por el servicio; `saveTypeConfig` de `ExpirationTicketsService` deja de existir (el controller llama a `save`). Importar `ExpirationSettingsModule` en los tres módulos.
- [ ] **Step 4:** Tests → PASS; `npm run build` OK.
- [ ] **Step 5: Commit** `refactor(vencimientos): la config por tipo se lee de expiration_type_settings`

### Task 3: Cron unificado; se retiran cron propio, pre-sembrado y urgentes

**Files:**
- Modify: `backend/src/monitoring/monitoring.service.ts` (+ spec) — `readActiveItems`
- Modify: `backend/src/monitoring/monitoring-auto-tickets.cron.ts` (+ spec)
- Modify: `backend/src/notifications/expiration-tickets.service.ts` (+ spec)
- Modify: `backend/src/notifications/notifications-config.controller.ts` (+ spec)
- Modify: `backend/src/notifications/dto/expiration-item.dto.ts`

**Interfaces:**
- Consumes: `ExpirationSettingsService.getAll` (Task 1).
- Produces: `readActiveItems(source)` devuelve además `ticketRuleFor: (item: MonitoringItemDto) => { autoTicket: boolean; autoTicketSince: Date | null }`.
  - BACKUP/NETWORK: `item => rules.rule(item.signalKey)`.
  - EXPIRATION: por `item.detail.type` → `{ autoTicket: s.enabled && s.helpdeskTeamId != null, autoTicketSince: s.autoTicketSince }`.
- `MonitoringAutoTicketsCron.runExpirations()` con `@Cron('0 8 * * *')`.

- [ ] **Step 1: Failing tests** (cron spec, mismo estilo que los existentes; `setup` pasa `ticketRuleFor` en vez de `rules.rule`):
  - `runExpirations lee EXPIRATION y abre ticket de un ítem elegible` → `readActiveItems` llamado con `'EXPIRATION'`, `openTicketForItem` 1 vez.
  - `primera corrida (windowStartAt null) no abre tickets`.
  - `no abre ticket si ticketRuleFor da autoTicket false (tipo apagado o sin equipo)`.
  - `ítem que entró antes de autoTicketSince no se ticketea`.
  - Los tests existentes de BACKUP/NETWORK pasan usando `ticketRuleFor`.
  - monitoring spec: `ticketRuleFor de EXPIRATION resuelve por detail.type: un vencido de domain usa la config de domain`; `tipo enabled sin equipo → autoTicket false`; `vencido de tipo apagado → autoTicket false aunque otro tipo esté activo`.
  - notifications: `ExpirationTicketsService ya no tiene createPendingExpirationTickets ni getUrgentBacklogPreview`; controller `ya no expone urgentPreview ni createUrgentTickets` (mismo estilo que el test de `getExpirations` retirado).
- [ ] **Step 2:** `npx jest src/monitoring src/notifications` → FAIL.
- [ ] **Step 3:** Implementar `ticketRuleFor` y `runExpirations` (el `run(source)` existente usa `read.ticketRuleFor(item)` en lugar de `rules.rule(item.signalKey)`; `keepPrefixes` vacío para EXPIRATION: la lectura de InfraDoc es todo o nada). Borrar `createPendingExpirationTickets`, `seedBacklogForType`, `getUrgentBacklogPreview`, `createUrgentBacklogTickets`, `getUrgentCandidates`, los endpoints y DTOs de urgentes.
- [ ] **Step 4:** `npx jest src/monitoring src/notifications` → PASS; `npm run build` OK.
- [ ] **Step 5: Commit** `refactor(vencimientos): tickets automáticos en el cron de Monitoreo; se retiran cron propio y urgentes`

### Task 4: Limpieza de la config de Odoo + drop de columnas

**Files:**
- Modify: `backend/src/integration-config/entities/odoo-config.entity.ts`
- Modify: `backend/src/integration-config/dto/odoo-config.dto.ts`
- Modify: `backend/src/integration-config/integration-config.service.ts` (+ spec)
- Create: `backend/src/migrations/1794000000000-DropOdooExpirationConfig.ts`

**Interfaces:**
- Produces: `OdooConfigResponseDto` sin `expirationsTypeConfigs`, `expirationsHelpdeskTeamId`, `expirationsTicketDaysAhead`, `expirationsTagIds`.

- [ ] **Step 1: Failing test:** `patchOdoo ignora/rechaza expirationsTypeConfigs` → la respuesta de `getOdoo()` no tiene ninguna de las 4 claves (`expect(Object.keys(res)).not.toContain(...)`).
- [ ] **Step 2:** `npx jest src/integration-config` → FAIL.
- [ ] **Step 3:** Quitar los 4 campos de entidad, DTOs (request y response), `getOdoo`/`getOdooConfigDecrypted`/`patchOdoo` y `validateExpirationTypeConfigs`. Migración: `up` dropea `expiration_type_configs`, `expirations_helpdesk_team_id`, `expirations_ticket_days_ahead`, `expirations_tag_ids` de `odoo_config`; `down` las recrea y reconstruye `expiration_type_configs` desde `expiration_type_settings` (`jsonb_object_agg`).
- [ ] **Step 4:** `npx jest` (suite completa backend) → PASS; `npm run build` OK; correr la migración local y verificar que `odoo_config` ya no tiene esas columnas.
- [ ] **Step 5: Commit** `refactor(integraciones): se quita la config de vencimientos de odoo_config`

### Task 5: Frontend Admin → Vencimientos

**Files:**
- Modify: `frontend/src/app/core/services/notifications.service.ts` (+ spec) — `getTypeConfigs()`, quitar urgentes
- Modify: `frontend/src/app/core/models/notification.models.ts` — quitar `UrgentBacklog*`
- Modify: `frontend/src/app/core/services/integration-config.service.ts` — quitar los 4 campos del modelo de Odoo
- Modify: `frontend/src/app/features/admin/notifications-config/notifications-config.component.{ts,html,spec.ts}`
- Delete: `frontend/src/app/features/admin/notifications-config/urgent-tickets-dialog/` (y su declaración en `admin.module.ts`)
- Modify: `frontend/src/app/features/admin/notifications-config/type-edit-dialog/*` solo si el tipo de respuesta de `patchTypeConfig` cambia
- Modify: comentarios de `task-drawer.component.ts:139,463` que nombran `expirationsTypeConfigs`

**Interfaces:**
- Consumes: `GET /notifications/config` → `ExpirationTypeSettingsView[]` (Task 2).
- Produces: `NotificationsService.getTypeConfigs(): Observable<(ExpirationTypeConfigEntry & { type: ExpirationType })[]>`; `patchTypeConfig` tipado con la fila devuelta.

- [ ] **Step 1: Failing tests:**
  - service: `getTypeConfigs hace GET a /notifications/config`.
  - componente: `carga las filas desde getTypeConfigs (no desde getOdoo)`; `ya no muestra el botón Tickets urgentes` (no hay elemento con texto "Tickets urgentes").
- [ ] **Step 2:** `npx ng test ... --include="src/app/features/admin/notifications-config/**/*.spec.ts"` y `--include="src/app/core/services/notifications.service.spec.ts"` → FAIL.
- [ ] **Step 3:** `ngOnInit` usa `forkJoin({ configs: notifications.getTypeConfigs(), teams: svc.getHelpdeskTeams() })`; quitar botón, `openUrgentTickets`, dialog y métodos/modelos de urgentes.
- [ ] **Step 4:** Suite completa frontend → PASS; `npx ng build --configuration development` OK.
- [ ] **Step 5: Commit** `refactor(admin): Vencimientos lee su config propia y se quita Tickets urgentes`

### Task 6: Docs

**Files:**
- Modify: `frontend/src/assets/docs/52-admin-monitoreo.md` — sin "Tickets urgentes"; el cron de las 8am es el de Monitoreo.
- Modify: `CLAUDE.md` — regla 6 (config en `expiration_type_settings`, protección del backlog por `monitoring_item_first_seen` + `auto_ticket_since`, `expiration_tickets` sigue como registro de ticket/tarea), sección `/monitoreo` (crons 7:30 backups / 8:00 red / 8:00 vencimientos), estructura del backend (`expiration-settings/`).
- Modify: `docs/odoo/api.md` solo si menciona `expirationsTypeConfigs`.

- [ ] **Step 1:** Editar y verificar que `grep -rn "Tickets urgentes\|expirationsTypeConfigs\|urgent-" CLAUDE.md frontend/src docs backend/src` no devuelve nada fuera de migraciones y specs de "ya no existe".
- [ ] **Step 2:** Suite de docs frontend (`--include="src/app/features/docs/**/*.spec.ts"`) → PASS.
- [ ] **Step 3: Commit** `docs(vencimientos): config propia y cron de Monitoreo`

## Después del deploy (no es tarea de código)

Revisar Monitoreo → Vencimientos con "Sin ticket" y abrir a mano lo que entró a la ventana entre la última corrida del cron viejo y el deploy (ver "Transición del deploy" en el spec).
