# Catálogo de señales de Monitoreo (Backups y Red) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin → Monitoreo, solapas Backups y Red, con el mismo catálogo editable que Reglas de desvío (toggle, umbral, excepciones por cliente, textos, ticket automático) y un cron que abre tickets automáticos sin alud.

**Architecture:** Backend: tablas nuevas `monitoring_signal_rules` / `monitoring_signal_client_overrides` / `monitoring_item_first_seen`, un `MonitoringSignalRulesService` que devuelve un resolver efectivo que consumen los builders, y un cron en el módulo de monitoreo que reemplaza a `UnifiCronService`. Frontend: la fila de señal, el panel de excepciones y el diálogo de textos se extraen a `features/admin/signal-rules/` con un adaptador de API; Desvíos y Monitoreo los usan.

**Tech Stack:** NestJS · TypeORM · PostgreSQL · Jest (backend) · Angular 19 + Material · Karma/Jasmine (frontend).

**Spec:** `docs/superpowers/specs/2026-12-09-monitoring-signal-catalog-design.md`

## Global Constraints

- Código en inglés; commits y textos de UI en español. TDD: test antes de implementación.
- Backend tests: `cd backend && npx jest <pattern>`. Frontend: `cd frontend && npx ng test --watch=false --include="<glob>"` (Karma/Jasmine; mockear servicios con HttpClient, no `HttpClientTestingModule`).
- Solo Angular Material en templates; `mat-form-field appearance="outline" subscriptSizing="dynamic"`, sin altura propia. Sin standalone components.
- Endpoints de config: solo `ADMIN`.
- Sin fila en `monitoring_signal_rules` ⇒ señal **activa**, `autoTicket = false`, umbral = `defaultThreshold` del registry.
- `backup.stale`: numérica, default **48**, frase `before: 'Un job no corre hace más de'`, `after: 'h'`. Resto de Backups y Red: booleanas. Vencimientos no entra al catálogo (400 si se pide).
- Migración Red: si `unifi_auto_config.enabled`, `auto_ticket = true` para las señales cuya severidad UniFi esté en `severities`: `network.wan_down`, `network.console_offline` → `critical`; `network.wan_failover`, `network.device_offline` → `high`; con `auto_ticket_since = NULL`. `helpdesk_team_id`/`tag_ids` → `monitoring_source_settings` fila `NETWORK`. La tabla `unifi_auto_config` no se borra.
- `auto_ticket_since = now()` cada vez que `autoTicket` pasa de false a true.
- Cron abre ticket solo si: ítem CRIT/WARN, sin ticket (`odooTicketId == null`), regla `autoTicket`, `auto_ticketed_at IS NULL`, y (`auto_ticket_since IS NULL` o `first_seen_at > auto_ticket_since`). Ítems que dejan de estar activos se borran de `monitoring_item_first_seen`.
- Cron backups **07:30** (lectura en vivo); cron red **08:00**.
- Red sigue guardando tickets en `unifi_tickets`.
- Variables de texto de ticket de monitoreo: `{cliente}`, `{señal}`, `{detalle}`. Defaults: Backups título `[Backup] {cliente}: {señal}`, descripción `{detalle}`; Red título `[UniFi] {cliente}: {señal}`, descripción `{detalle}`. `{señal}` = título del ítem; `{detalle}` = la descripción que hoy se genera (jobs afectados / sitio+dispositivo+mensaje).

## Review Focus

1. **Desvíos sin regresión tras la extracción** — toggle, umbral, excepciones y textos se guardan igual que antes → Task 5 corre los specs de Desvíos existentes + nuevo spec del row.
2. **Job `Failed` con `backup.failed` apagado** — no debe desaparecer si además está vencido: cae a `backup.stale` → test en Task 3.
3. **Cliente con todas sus alertas de red en señales apagadas** — debe verse como "Red sin alertas", no desaparecer → test en Task 3.
4. **Odoo falla en el cron** — el ítem no queda marcado y se reintenta en la próxima corrida; un error no corta el resto → test en Task 4.
5. **Umbral inválido (vacío, negativo o no numérico)** — 400 en backend; en UI revierte al valor anterior → test en Task 1 (`thresholdNumber < 0` → BadRequest) y comportamiento heredado del row en Task 5.

---

### Task 1: Registry, entidades, migración y servicio de reglas

**Files:**
- Modify: `backend/src/monitoring/monitoring-signals.registry.ts`
- Create: `backend/src/monitoring/entities/monitoring-signal-rule.entity.ts`, `monitoring-signal-client-override.entity.ts`, `monitoring-item-first-seen.entity.ts`
- Create: `backend/src/migrations/1793700000000-MonitoringSignalCatalog.ts`
- Create: `backend/src/monitoring/monitoring-signal-rules.service.ts` (+ `.spec.ts`), `backend/src/monitoring/dto/monitoring-signal-rules.dto.ts`
- Create: `backend/src/monitoring/monitoring-ticket-defaults.ts`; Create: `backend/src/common/render-template.ts` (genérico `renderTemplate(template: string, vars: Record<string,string>): string`, mismo comportamiento que `renderDeviationTemplate`, que pasa a delegar en él)
- Modify: `backend/src/monitoring/monitoring.module.ts`

**Interfaces:**
- Produces:
  - `MonitoringSignal` suma `valueType: 'number' | 'boolean'`, `phrase?: { before: string; after: string }`, `defaultThreshold?: number`. `getCatalogSignals(source: 'BACKUP' | 'NETWORK'): MonitoringSignal[]`.
  - `MONITORING_TICKET_DEFAULTS: Record<'BACKUP'|'NETWORK', { title: string; description: string }>`.
  - Entidad `MonitoringSignalRule` (`monitoring_signal_rules`): `id uuid`, `signalKey` (unique), `enabled` (default true), `autoTicket` (default false), `thresholdNumber numeric null` (reusar `numericTransformer`), `ticketTitle`/`ticketDescription text null`, `autoTicketSince timestamptz null`, timestamps.
  - Entidad `MonitoringSignalClientOverride` (`monitoring_signal_client_overrides`): `signalKey`, `clientId` FK `clients` CASCADE, `enabled`, `thresholdNumber`; unique (`signal_key`,`client_id`).
  - Entidad `MonitoringItemFirstSeen` (`monitoring_item_first_seen`): `itemId varchar PK`, `firstSeenAt timestamptz`, `autoTicketedAt timestamptz null`.
  - `interface MonitoringCatalogSignal { key; label; valueType; phrase | null; enabled; autoTicket; thresholdNumber: number | null; ticketTitle; ticketDescription; defaultTicketTitle; defaultTicketDescription; overrides: MonitoringOverrideView[] }`, `MonitoringOverrideView` = misma forma que `DeviationOverrideView`.
  - `interface EffectiveSignal { enabled: boolean; threshold: number | null }`; `type SignalResolver = (signalKey: string, clientId: string | null) => EffectiveSignal`.
  - `class EffectiveMonitoringRules { resolve: SignalResolver; rule(signalKey): { autoTicket: boolean; autoTicketSince: Date | null; ticketTitle: string | null; ticketDescription: string | null } }` (sin fila → defaults).
  - `MonitoringSignalRulesService`: `getCatalog(source): Promise<MonitoringCatalogSignal[]>`, `upsertRule(signalKey, dto: UpsertMonitoringRuleDto): Promise<MonitoringCatalogSignal>`, `createOverride(signalKey, dto)`, `updateOverride(id, dto)`, `removeOverride(id)`, `getEffective(): Promise<EffectiveMonitoringRules>`.
  - `UpsertMonitoringRuleDto { enabled?; autoTicket?; thresholdNumber? (>= 0); ticketTitle?: string|null; ticketDescription?: string|null }`; override DTOs iguales a los de desvíos.

- [ ] **Step 1: Tests que fallan** en `monitoring-signal-rules.service.spec.ts` (repos mockeados como en `deviation-rules.service.spec.ts`):
  - `getCatalog('BACKUP')` sin filas → 4 señales, todas `enabled: true`, `autoTicket: false`; `backup.stale.thresholdNumber === 48`, las demás `null`.
  - `getCatalog('EXPIRATION' as any)` → `BadRequestException`.
  - `upsertRule('backup.stale', { thresholdNumber: 170 })` guarda y devuelve 170; `{ thresholdNumber: -1 }` → BadRequest; `thresholdNumber` en señal booleana → BadRequest; clave desconocida o de vencimientos → NotFound.
  - `upsertRule(k, { autoTicket: true })` con regla previa `autoTicket: false` setea `autoTicketSince` ≈ now; con regla previa ya `true` no lo cambia.
  - `getEffective().resolve('backup.stale', 'c1')` con override `{ thresholdNumber: 170 }` → `{ enabled: true, threshold: 170 }`; con override `enabled: false` → `enabled: false`; otro cliente → global 48; regla global `enabled: false` → `enabled: false` para todos.
  - Override duplicado (mismo cliente/señal) → Conflict.
- [ ] **Step 2:** `cd backend && npx jest monitoring-signal-rules` → FAIL.
- [ ] **Step 3:** Implementar registry, entidades, servicio, defaults, `renderTemplate` (y `renderDeviationTemplate` delega). Registrar entidades + servicio en `MonitoringModule`.
- [ ] **Step 4:** Migración `1793700000000-MonitoringSignalCatalog`: crea las 3 tablas, copia `unifi_auto_config` según Global Constraints (SQL `INSERT ... SELECT` sobre la fila id=1 solo si existe y `enabled`), upsert `monitoring_source_settings` `NETWORK`. `down` borra las tablas nuevas y la fila `NETWORK`.
- [ ] **Step 5:** `npx jest monitoring-signal-rules deviation` → PASS; `npm run migration:run` contra la DB local OK.
- [ ] **Step 6: Commit** `feat(monitoring): catálogo de señales persistido (reglas, excepciones, first-seen)`

### Task 2: Endpoints de reglas y settings de Red

**Files:**
- Create: `backend/src/monitoring/monitoring-signal-rules.controller.ts` (+ spec)
- Modify: `backend/src/monitoring/monitoring-settings.controller.ts` (+ spec)

**Interfaces:**
- Consumes: `MonitoringSignalRulesService` (Task 1).
- Produces (`@Controller('monitoring/signal-rules')`, `@Roles(ADMIN)`): `GET catalog/:source` (`backup|network`, case-insensitive) · `PUT :signalKey` · `POST :signalKey/overrides` · `PATCH overrides/:id` · `DELETE overrides/:id`. Settings: `GET/PATCH monitoring/settings/:source` acepta `backup` y `network`; `expiration` → 400.

- [ ] **Step 1: Tests que fallan:** controller delega cada endpoint al service con los args parseados; `catalog/expiration` → 400; settings `network` ya no da 400, `expiration` sí.
- [ ] **Step 2:** `npx jest monitoring-signal-rules.controller monitoring-settings.controller` → FAIL.
- [ ] **Step 3:** Implementar; registrar controller en el módulo.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(monitoring): endpoints del catálogo de señales y settings de Red`

### Task 3: Builders con reglas efectivas y textos del ticket

**Files:**
- Modify: `backend/src/monitoring/builders/backup-items.builder.ts` (+ spec), `network-items.builder.ts` (+ spec)
- Modify: `backend/src/monitoring/monitoring.service.ts` (+ spec)
- Modify: `backend/src/unifi/unifi-alerts.service.ts` (+ spec)

**Interfaces:**
- Consumes: `SignalResolver`, `EffectiveMonitoringRules`, `MONITORING_TICKET_DEFAULTS`, `renderTemplate` (Task 1); `MonitoringSettingsService.get('NETWORK')`.
- Produces:
  - `buildBackupItems(statuses, resolve: SignalResolver)`, `buildNetworkItems(alerts, sites, resolve: SignalResolver)`.
  - `MonitoringService.openTicketForItem(item: MonitoringItemDto, rules: EffectiveMonitoringRules): Promise<{ odooTicketId: number }>` (público; `createTicket(itemId)` = `getItem` + validaciones + `openTicketForItem`).
  - `MonitoringService.readActiveItems(source: 'BACKUP' | 'NETWORK'): Promise<{ items: MonitoringItemDto[]; rules: EffectiveMonitoringRules }>` (lectura en vivo, solo clientes activos; usada por el cron).
  - `UnifiAlertsService.createTicket(alertId, siteId, clientId, teamId, tagIds, title, description): Promise<{ odooTicketId: number }>` reemplaza a `createManualTicket` (mismo chequeo de duplicado en `unifi_tickets`).

- [ ] **Step 1: Tests que fallan:**
  - Backup: `resolve` con `backup.stale` threshold 170 para `c1` → job con `hoursAgo: 100` no genera ítem stale y el cliente sale `backup.ok`; título `Job sin ejecutar > 170 h`. Otro cliente con 100 h y default 48 → stale con título `> 48 h`.
  - Backup: `backup.failed` apagado y job Failed con `hoursAgo: 100` → ítem `backup.stale`; con `hoursAgo: 2` → cliente `backup.ok`.
  - Backup: `backup.no_data` apagado para el cliente → no emite ningún ítem para ese cliente.
  - Network: alerta `device_offline` con señal apagada → sin ítem; si era la única alerta del cliente y tiene site habilitado → ítem `network.ok`.
  - MonitoringService: ticket de backup usa título/descr. renderizados (`[Backup] Acme: Backup fallido`; texto propio `'{cliente} - {señal}'` → `'Acme - Backup fallido'`); ticket de red usa equipo/tags de `settings.get('NETWORK')` (fallback equipo Soporte) y título renderizado (ya no `Dispositivo offline — <id>`).
- [ ] **Step 2:** `npx jest builders monitoring.service unifi-alerts` → FAIL.
- [ ] **Step 3:** Implementar. Clasificación de backups: recorrer `failed → warning → stale` salteando señales apagadas para el cliente. Clientes "con alerta" en red = los que emitieron al menos un ítem. `MonitoringService` deja de inyectar `UnifiAutoConfigService`; `readItems`/`getBackupSnapshot`/`getBackupClient` obtienen `getEffective()` una vez por lectura.
- [ ] **Step 4:** Mismo comando → PASS; `npx jest monitoring` completo → PASS.
- [ ] **Step 5: Commit** `feat(monitoring): builders y tickets leen el catálogo de señales`

### Task 4: Cron de tickets automáticos

**Files:**
- Create: `backend/src/monitoring/monitoring-auto-tickets.cron.ts` (+ spec), `backend/src/monitoring/monitoring-first-seen.service.ts` (+ spec)
- Delete: `backend/src/unifi/unifi-cron.service.ts` (+ spec), `unifi-auto-config.service.ts`, `unifi-auto-config.controller.ts`, `dto/unifi-auto-config.dto.ts`, `entities/unifi-auto-config.entity.ts` (y sus specs); quitar de `unifi.module.ts`
- Modify: `backend/src/monitoring/monitoring.module.ts`

**Interfaces:**
- Consumes: `MonitoringService.readActiveItems`, `openTicketForItem` (Task 3).
- Produces:
  - `MonitoringFirstSeenService.sync(source: MonitoringSource, activeItemIds: string[], now: Date): Promise<Map<string, MonitoringItemFirstSeen>>` — inserta faltantes con `firstSeenAt = now`, borra los `itemId LIKE '<SOURCE>:%'` no activos, devuelve las filas activas. `markTicketed(itemId, at: Date)`.
  - `MonitoringAutoTicketsCron`: `@Cron('30 7 * * *') runBackups()`, `@Cron('0 8 * * *') runNetwork()`, ambos → `run(source)`.

- [ ] **Step 1: Tests que fallan** (servicios mockeados):
  - Elegible (CRIT, sin ticket, `autoTicket`, `since NULL`) → `openTicketForItem` llamado y `markTicketed`.
  - `autoTicket: false` → no abre. Ítem `OK` → no abre ni se registra en first-seen.
  - `autoTicketSince` posterior a `firstSeenAt` → no abre (backlog); `firstSeenAt` posterior → abre.
  - `autoTicketedAt` ya seteado (ticket cerrado, problema sigue) → no abre.
  - `openTicketForItem` falla en el 1º ítem → el 2º igual se procesa y el 1º no queda marcado.
  - Lectura de la fuente falla (`readActiveItems` rechaza) → no llama a `sync` (no borra first-seen) y no propaga.
  - `sync`: ítem que desaparece se borra; reaparece → `firstSeenAt` nuevo y `autoTicketedAt` null.
- [ ] **Step 2:** `npx jest monitoring-auto-tickets monitoring-first-seen` → FAIL.
- [ ] **Step 3:** Implementar; borrar UnifiCron/auto-config backend; registrar en `MonitoringModule`.
- [ ] **Step 4:** `npx jest` completo → PASS; `npm run build` OK.
- [ ] **Step 5: Commit** `feat(monitoring): tickets automáticos por señal con first-seen (reemplaza cron UniFi)`

### Task 5: Extraer fila, excepciones y textos a `features/admin/signal-rules/` y migrar Desvíos

Decisión: se ubican en `features/admin/signal-rules/` (no en `shared/`) porque solo los usa `AdminModule` y así no se cargan módulos Material/Forms en `SharedModule`.

**Files:**
- Create: `frontend/src/app/features/admin/signal-rules/signal-rules.models.ts`
- Create: `.../signal-rules/signal-rule-row/signal-rule-row.component.{ts,html,scss,spec.ts}`
- Move+rename: `deviation-rules/deviation-overrides-panel/*` → `signal-rules/signal-overrides-panel/signal-overrides-panel.component.*`; `deviation-rules/deviation-texts-dialog/*` → `signal-rules/signal-texts-dialog/signal-texts-dialog.component.*` (specs incluidos)
- Create: `frontend/src/app/features/admin/deviation-rules/deviation-rules-api.ts`
- Modify: `deviation-rules.component.{ts,html,spec.ts}`, `admin.module.ts`

**Interfaces:**
- Produces:
  - `SignalRuleView` = campos comunes de `DeviationCatalogSignal`/`MonitoringCatalogSignal` (`key, label, valueType, phrase, enabled, thresholdNumber, ticketTitle, ticketDescription, defaultTicketTitle, defaultTicketDescription, overrides`) + `autoTicket?: boolean`.
  - `SignalRulesApi { upsertRule(key, p: { enabled?; autoTicket?; thresholdNumber?; ticketTitle?; ticketDescription? }): Observable<SignalRuleView>; createOverride(key, p: CreateDeviationOverridePayload): Observable<DeviationOverrideView>; updateOverride(id, p): Observable<DeviationOverrideView>; removeOverride(id): Observable<void> }`.
  - `deviationRulesApi(svc: DeviationRulesService, taskType: TaskType): SignalRulesApi`.
  - `<app-signal-rule-row [signal] [clients] [api] [groupLabel] [showAutoTicket]="false" (signalChange)>`: guarda vía `api` (toggle, umbral, autoTicket), abre panel de excepciones y diálogo de textos; ante éxito emite `signalChange: SignalRuleView`; ante error revierte y snackbar (misma lógica que hoy en `DeviationRulesComponent`). Con `showAutoTicket` muestra un `mat-slide-toggle` "Ticket automático" en la fila.
  - Panel y diálogo reciben `api: SignalRulesApi` en vez de inyectar `DeviationRulesService`.

- [ ] **Step 1: Tests que fallan** `signal-rule-row.component.spec.ts` (api = spy): toggle llama `api.upsertRule(key, { enabled: false })` y emite el resultado; error → toggle vuelve a `true` y no emite; umbral `"170"` → `upsertRule(key, { thresholdNumber: 170 })`, `""` → no llama y revierte; `showAutoTicket=false` → no hay toggle "Ticket automático"; `true` → cambiarlo llama `upsertRule(key, { autoTicket: true })`.
- [ ] **Step 2:** `npx ng test --watch=false --include="src/app/features/admin/{signal-rules,deviation-rules}/**/*.spec.ts"` → FAIL.
- [ ] **Step 3:** Implementar; `DeviationRulesComponent` arma un `Map<TaskType, SignalRulesApi>` al cargar el catálogo y renderiza `app-signal-rule-row` por señal; `signalChange` → `replaceSignal` + `saved = true`. Ajustar specs movidos al nuevo input `api`.
- [ ] **Step 4:** Mismo comando → PASS (specs de Desvíos existentes incluidos).
- [ ] **Step 5: Commit** `refactor(admin): fila de señal, excepciones y textos compartidos (signal-rules)`

### Task 6: Solapas Backups y Red con el catálogo

**Files:**
- Create: `frontend/src/app/core/models/monitoring-signal-rules.models.ts`, `frontend/src/app/core/services/monitoring-signal-rules.service.ts`
- Create: `frontend/src/app/features/admin/monitoring-config/source-rules/source-rules.component.{ts,html,scss,spec.ts}`
- Delete: `monitoring-config/backup-ticket-route/*`, `features/admin/alerts-config/*`; quitar `getAutoConfig/patchAutoConfig` de `alerts.service.ts` y `UnifiAutoConfig` de `alerts.models.ts`
- Modify: `core/services/monitoring.service.ts` (`getSettings/patchSettings(source: 'backup' | 'network')`), `monitoring-config.component.{html,spec.ts}`, `admin.module.ts`

**Interfaces:**
- Consumes: `SignalRulesApi`, `<app-signal-rule-row>` (Task 5); endpoints Task 2.
- Produces: `MonitoringSignalRulesService.getCatalog(source: 'backup'|'network')`, `upsertRule`, `createOverride`, `updateOverride`, `removeOverride`, `asApi(): SignalRulesApi`. `<app-source-rules source="backup|network">`.

- [ ] **Step 1: Tests que fallan** `source-rules.component.spec.ts`: con `source="network"` carga catálogo y settings de `network`, renderiza una `app-signal-rule-row` por señal con `showAutoTicket` true; cambiar equipo → `patchSettings('network', { helpdeskTeamId: 5 })` y muestra "Cambios guardados"; error de carga → bloque "No se pudo cargar" con Reintentar; `signalChange` reemplaza la señal localmente sin recargar. `monitoring-config.component.spec.ts`: tabs Backups/Red contienen `app-source-rules` (ya no `app-alerts-config` ni `app-backup-ticket-route`).
- [ ] **Step 2:** `npx ng test --watch=false --include="src/app/features/admin/monitoring-config/**/*.spec.ts"` → FAIL.
- [ ] **Step 3:** Implementar reutilizando el layout de `_rules-layout.scss` y la lógica de equipo/tags de `backup-ticket-route` (banner con selector de equipo "Soporte (por defecto)" + card de la fuente con tags en el header + filas). Título del card: Backups → "Veeam · JetBackup · Acronis"; Red → "UniFi". Contador "N de M activas" como en Desvíos.
- [ ] **Step 4:** Mismo comando → PASS; suite frontend completa `npx ng test --watch=false` → PASS; `npx ng build` OK.
- [ ] **Step 5: Commit** `feat(admin): solapas Backups y Red de Monitoreo con catálogo de señales`

### Task 7: Docs y verificación manual

**Files:** Modify: `CLAUDE.md` (sección `/admin` → Monitoreo: "tabs Backups y Red = catálogo de señales (toggle, umbral, excepciones, textos, ticket automático; cron 7:30 backups / 8:00 red)"; regla 3: sumar `monitoring_item_first_seen` como excepción acotada), `docs/manual-usuario.md` (sección Admin → Monitoreo).

- [ ] **Step 1:** Actualizar docs.
- [ ] **Step 2:** Verificación manual con la app levantada: editar umbral de `backup.stale` y excepción por cliente → `/monitoreo` lo refleja; apagar una señal de red → desaparece; Desvíos sigue funcionando.
- [ ] **Step 3: Commit** `docs: catálogo de señales de Monitoreo`
- [ ] **Step 4:** Proponer al usuario el update a la cadena de mail (auto-ticket de backups = flujo antes manual).
