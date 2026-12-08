# Monitoreo — Fase 1 (vista unificada) · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nueva vista `/monitoreo` que unifica Backups, Red (UniFi) y Vencimientos en una bandeja por cliente/lista con modos Activos/Próximos/Todo, drawer con el detalle completo de cada fuente, "Abrir ticket" manual para las tres fuentes y ruta configurable (equipo + tags) del ticket de backups.

**Architecture:** Un `MonitoringModule` backend normaliza lo que ya calculan `BackupsService`, `UnifiAlertsService` y `ExpirationTicketsService` a un único `MonitoringItemDto`, mediante tres builders puros (uno por fuente) y un registry de señales en código con la severidad por defecto. Cada fuente se pide por separado (`GET /monitoring/sources/:source`) para que una fuente caída no tumbe la vista. Los tickets manuales de backups se guardan en una tabla nueva `monitoring_tickets`; red y vencimientos reutilizan `unifi_tickets` y `expiration_tickets`. Frontend: módulo lazy `monitoring` con utilidades puras de filtrado/agrupación y componentes Material.

**Tech Stack:** NestJS · TypeORM · PostgreSQL · Jest · Angular 19 (NgModules) · Angular Material · Karma/Jasmine

**Spec:** `docs/mockups/monitoreo-v2.html` (UI + sección "Notas de diseño") · referencia previa `docs/mockups/atencion-v1.html`

**Fuera de esta fase** (planes siguientes, ver final): catálogo editable de señales + tickets automáticos (Fase 2) · mover el alcance desde Admin, redirects y borrar `/backups` `/alertas` `/notifications` (Fase 3). En Fase 1 las vistas viejas y Admin **siguen funcionando sin cambios**.

## Global Constraints

- Código en inglés; commits y docs en español; cada commit termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- TDD: test primero, verlo fallar, implementar.
- Rama: `feature/monitoring` desde `develop` (acordar con el usuario antes del primer edit de código).
- No cachear InfraDoc: los ítems de vencimientos se leen en vivo; `monitoring_tickets` solo guarda tickets propios (excepción acotada igual que `expiration_tickets`).
- Roles: ver `/monitoreo` y `GET /monitoring/*` → `ADMIN, TL, TECHNICIAN, COORDINATOR` (DISPLAY sigue cerrado por defecto). Abrir ticket → mismos 4 roles.
- Severidades: `CRIT | WARN | UPCOMING | OK`. Activos = `CRIT|WARN`; Próximos = `UPCOMING`; Todo = todas.
- Severidad por defecto (registry, editable recién en Fase 2):
  - Backups: job `Failed` → CRIT · job `Warning` → WARN · job sin correr > **30 h** (no `isRunning`) → WARN · cliente `no_data`/`disconnected` → WARN.
  - Red: `wan_down`, `console_offline` → CRIT · `wan_failover`, `device_offline` → WARN.
  - Vencimientos: `daysUntil < 0` → CRIT · `0 ≤ daysUntil ≤ umbral` → WARN · `umbral < daysUntil ≤ 90` → UPCOMING. Umbral = `expirationsTypeConfigs[type].daysAhead` de la config de Odoo; si falta, **15**.
- Etiquetas de tipo de vencimiento: `asset_warranty`→`Garantía`, `certificate`→`Certificado`, `domain`→`Dominio`, `software`→`Licencia`.
- Angular: sin standalone, solo Material (`appearance="outline"`, sin altura custom en form fields), sin `::ng-deep`, tokens de `tokens.scss`, íconos SVG inline. Estado local actualizado con la respuesta, sin recargar (regla de reactividad de CLAUDE.md).
- Backend test: `cd backend && npx jest <path>` · Frontend test: `cd frontend && npx ng test --watch=false --include=<path>`.

## Review Focus

1. **Una fuente falla** (Veeam caído, UniFi sin API key, InfraDoc sin respuesta) → esa fuente responde `{ ok: false, error }` con 200 y las otras dos se ven normal; la UI muestra un aviso "Sin lectura de {fuente}". Tests en Task 4 y Task 7.
2. **Auto-resolución de tickets de backup solo con lectura OK**: si la lectura de backups falla, no se marca `resolvedAt` en ninguna fila de `monitoring_tickets`. Test en Task 3.
3. **Vencimiento de un cliente InfraDoc sin match en InfraOps** → el ítem sale con `clientId: null`, se agrupa por nombre, y "Abrir ticket" responde 400 con mensaje claro. Tests en Task 2 y Task 5.
4. **Doble click en "Abrir ticket" / ítem que ya tiene ticket** → 409 sin crear un segundo ticket en Odoo; el botón queda deshabilitado mientras la request está en curso. Tests en Task 5 y Task 9.
5. **Job en ejecución con `lastRunAt` viejo** no es "sin correr"; **job que nunca corrió** (`lastResult: null`) no es Failed. Tests en Task 1.

---

### Task 0: Rama y mockups

- [ ] **Step 1:** `git checkout develop && git pull && git checkout -b feature/monitoring`
- [ ] **Step 2:** Commit de `docs/mockups/atencion-v1.html`, `docs/mockups/monitoreo-v2.html` y este plan: `docs(monitoreo): mockups y plan fase 1`.

---

### Task 1: Tipos, registry de señales y builder de Backups

**Files:**
- Create: `backend/src/monitoring/dto/monitoring-item.dto.ts`
- Create: `backend/src/monitoring/monitoring-signals.registry.ts`
- Create: `backend/src/monitoring/builders/backup-items.builder.ts`
- Test: `backend/src/monitoring/builders/backup-items.builder.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export type MonitoringSource = 'BACKUP' | 'NETWORK' | 'EXPIRATION';
  export type MonitoringSeverity = 'CRIT' | 'WARN' | 'UPCOMING' | 'OK';
  export interface MonitoringItemDto {
    id: string;                 // estable, ver formatos abajo
    source: MonitoringSource;
    signalKey: string;          // clave del registry
    provider: string;           // 'Veeam' | 'JetBackup' | 'Acronis' | 'UniFi' | 'Garantía' | 'Certificado' | 'Dominio' | 'Licencia'
    severity: MonitoringSeverity;
    clientId: string | null;    // uuid InfraOps
    clientName: string;
    title: string;
    subtitle: string;
    count: number;              // ×N agrupados (backups); 1 en el resto
    since: string | null;       // ISO
    odooTicketId: number | null;
    detail: BackupItemDetail | NetworkItemDetail | ExpirationItemDetail;
  }
  export interface BackupItemDetail { kind: 'BACKUP'; jobs: BackupJobStatusDto[]; affectedJobIds: string[]; lastReadAt: string; }
  export interface NetworkItemDetail { kind: 'NETWORK'; siteName: string; deviceName: string; deviceModel: string; alertType: string; message: string; }
  export interface ExpirationItemDetail { kind: 'EXPIRATION'; type: ExpirationType; itemName: string; expireDate: string; daysUntil: number; thresholdDays: number; }
  export interface MonitoringSourceResultDto { source: MonitoringSource; ok: boolean; error: string | null; readAt: string; items: MonitoringItemDto[]; }

  // registry
  export interface MonitoringSignal { key: string; source: MonitoringSource; label: string; defaultSeverity: 'CRIT' | 'WARN'; }
  export const MONITORING_SIGNALS: MonitoringSignal[];
  export function getMonitoringSignal(key: string): MonitoringSignal;   // throws si no existe
  export const BACKUP_STALE_HOURS = 30;

  // builder
  export function buildBackupItems(statuses: ClientBackupStatusDto[]): MonitoringItemDto[];
  ```
- Claves del registry: `backup.failed`, `backup.warning`, `backup.stale`, `backup.no_data`, `network.wan_down`, `network.console_offline`, `network.wan_failover`, `network.device_offline`, `expiration.expired`, `expiration.asset_warranty`, `expiration.certificate`, `expiration.domain`, `expiration.software`.
- Id de backup: `BACKUP:{clientId}:{signalKey}`; ítem OK: `BACKUP:{clientId}:ok`.

- [ ] **Step 1: Tests que fallan** (`backup-items.builder.spec.ts`)
  - `agrupa 2 jobs Failed del mismo cliente en un ítem backup.failed con count 2, severity CRIT, subtitle "FS · SQL01 — Failed", affectedJobIds de ambos`.
  - `cada job cae en una sola señal con prioridad failed > warning > stale`: un job Failed con hoursAgo 52 no genera backup.stale.
  - `job Success con hoursAgo 31 y isRunning false → backup.stale WARN`; `con isRunning true → no genera ítem`.
  - `job con lastResult null no genera backup.failed` (Review Focus 5).
  - `cliente con status 'disconnected' → un ítem backup.no_data WARN con count 1 y jobs []`.
  - `cliente sin señales activas → un ítem OK con id BACKUP:{clientId}:ok y title "Backups OK"`.
  - `provider: el del job afectado ('VEEAM'→'Veeam', 'JETBACKUP'→'JetBackup', 'ACRONIS'→'Acronis'); si mezcla proveedores, los une con " + "`.
  - `since = el lastRunAt más viejo de los jobs afectados`.
  - `odooTicketId null siempre (lo completa el servicio)`.
- [ ] **Step 2:** `npx jest src/monitoring/builders/backup-items.builder.spec.ts` → FAIL.
- [ ] **Step 3:** Implementar DTOs, registry (labels en español, p. ej. `backup.stale` → "Un job no corre hace más de 30 h") y `buildBackupItems`. Títulos: failed "Backup fallido", warning "Backup con warning", stale "Job sin ejecutar > 30 h", no_data "Sin lectura de backups".
- [ ] **Step 4:** Jest → PASS.
- [ ] **Step 5:** Commit `feat(monitoring): registry de señales y builder de backups`.

---

### Task 2: Builders de Red y Vencimientos

**Files:**
- Create: `backend/src/monitoring/builders/network-items.builder.ts`
- Create: `backend/src/monitoring/builders/expiration-items.builder.ts`
- Test: `backend/src/monitoring/builders/network-items.builder.spec.ts`
- Test: `backend/src/monitoring/builders/expiration-items.builder.spec.ts`

**Interfaces:**
- Consumes: tipos y registry de Task 1; `AlertWithTicketDto`; `UnifiSiteConfig`; `ExpirationItemDto`.
- Produces:
  ```ts
  export function buildNetworkItems(alerts: AlertWithTicketDto[], enabledSites: UnifiSiteConfig[]): MonitoringItemDto[];
  export function buildExpirationItems(
    items: ExpirationItemDto[],
    thresholdsByType: Record<ExpirationType, number>,
    clientIdByInfradocId: Map<number, string>,
  ): MonitoringItemDto[];
  ```
- Id de red: `NETWORK:{alertId}`; ítem OK: `NETWORK:{clientId}:ok`. Id de vencimiento: `EXPIRATION:{type}:{sourceId}:{expireDate}`.

- [ ] **Step 1: Tests que fallan**
  - Red: `wan_down → network.wan_down CRIT, title "WAN caída", subtitle "{siteName} · {deviceName}", odooTicketId copiado de la alerta`.
  - Red: `device_offline → WARN title "Dispositivo offline"`; `wan_failover → WARN "WAN en failover"`; `console_offline → CRIT "Controller offline"`.
  - Red: `cliente con sites habilitados y sin alertas → un ítem OK "Red sin alertas" con subtitle "{n} sites"`; `cliente con alertas no recibe ítem OK`.
  - Vencimientos: `daysUntil -4 → expiration.expired CRIT title "{Tipo} vencido"`; `daysUntil 5 con umbral 15 → expiration.domain WARN title "Vence en 5 días"`; `daysUntil 16 con umbral 15 → UPCOMING`; `daysUntil 91 → excluido`.
  - Vencimientos: `clientId mapeado por infradocId`; `InfraDoc clientId sin match → clientId null y clientName de InfraDoc` (Review Focus 3).
  - Vencimientos: `since = expireDate`, `detail.thresholdDays = umbral del tipo`, `odooTicketId copiado`.
- [ ] **Step 2:** Jest de ambos specs → FAIL.
- [ ] **Step 3:** Implementar ambos builders.
- [ ] **Step 4:** Jest → PASS.
- [ ] **Step 5:** Commit `feat(monitoring): builders de red y vencimientos`.

---

### Task 3: `monitoring_tickets` (tickets propios de backups)

**Files:**
- Create: `backend/src/monitoring/entities/monitoring-ticket.entity.ts`
- Create: `backend/src/migrations/1793400000000-MonitoringTickets.ts`
- Create: `backend/src/monitoring/monitoring-tickets.service.ts`
- Test: `backend/src/monitoring/monitoring-tickets.service.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  @Entity('monitoring_tickets') class MonitoringTicket {
    id: string /* uuid */; itemId: string /* item_id varchar */; clientId: string /* client_id uuid */;
    odooTicketId: number /* odoo_ticket_id int */; createdAt: Date; resolvedAt: Date | null /* resolved_at */;
  }
  // índice único parcial: (item_id) WHERE resolved_at IS NULL
  class MonitoringTicketsService {
    attachOpenTickets(items: MonitoringItemDto[], readOk: boolean): Promise<MonitoringItemDto[]>;
    findOpen(itemId: string): Promise<MonitoringTicket | null>;
    save(itemId: string, clientId: string, odooTicketId: number): Promise<MonitoringTicket>;
  }
  ```

- [ ] **Step 1: Tests que fallan**
  - `attachOpenTickets copia odooTicketId de la fila abierta con el mismo itemId`.
  - `con readOk true, marca resolvedAt en las filas abiertas cuyo itemId ya no está en items`.
  - `con readOk false no marca ninguna fila como resuelta` (Review Focus 2).
  - `una fila resuelta no se vuelve a adjuntar si el ítem reaparece`.
- [ ] **Step 2:** Jest → FAIL.
- [ ] **Step 3:** Entidad, migración (tabla + índice parcial `UQ_monitoring_tickets_open_item`) y servicio. Registrar la entidad donde se registran las demás (`database/data-source.ts` / `TypeOrmModule.forFeature`).
- [ ] **Step 4:** Jest → PASS; `npm run migration:run` contra la DB local sin errores.
- [ ] **Step 5:** Commit `feat(monitoring): tabla monitoring_tickets`.

---

### Task 4: `GET /monitoring/sources/:source`

**Files:**
- Create: `backend/src/monitoring/monitoring.service.ts`
- Create: `backend/src/monitoring/monitoring.controller.ts`
- Create: `backend/src/monitoring/monitoring.module.ts`
- Modify: `backend/src/app.module.ts` (importar `MonitoringModule`)
- Modify (exports si falta): `backups.module.ts`, `unifi.module.ts`, `notifications.module.ts`
- Test: `backend/src/monitoring/monitoring.service.spec.ts`, `backend/src/monitoring/monitoring.controller.spec.ts`

**Interfaces:**
- Consumes: builders (Tasks 1–2), `MonitoringTicketsService` (Task 3), `BackupsService.getAllClientStatuses()`, `UnifiAlertsService.getAlerts()`, `UnifiSitesService.findEnabled()`, `ExpirationTicketsService.getExpirationsWithTickets(90)`, `IntegrationConfigService.getOdoo()` (umbrales), repo `Client` (mapa infradocId → id).
- Produces:
  ```ts
  class MonitoringService {
    getSource(source: MonitoringSource): Promise<MonitoringSourceResultDto>;
    getItem(itemId: string): Promise<MonitoringItemDto>; // recalcula la fuente del id; NotFound si no está
  }
  // GET /monitoring/sources/:source  (source = backup | network | expiration, case-insensitive; otro → 400)
  ```

- [ ] **Step 1: Tests que fallan**
  - Servicio: `getSource('BACKUP') arma ítems y pasa readOk true a attachOpenTickets`.
  - Servicio: `si BackupsService lanza, devuelve { ok:false, error:mensaje, items:[] } y llama attachOpenTickets con readOk false` (Review Focus 1 y 2).
  - Servicio: `si UnifiAlertsService lanza → ok:false sin propagar`; `si InfraDoc lanza → ok:false sin propagar`.
  - Servicio: `getSource('EXPIRATION') usa daysAhead de expirationsTypeConfigs y 15 si falta`.
  - Controller: `source inválido → 400`; `roles ADMIN, TL, TECHNICIAN, COORDINATOR` (metadata de `@Roles`).
- [ ] **Step 2:** Jest → FAIL.
- [ ] **Step 3:** Implementar. Lógica de negocio en el servicio; el controller solo valida el parámetro.
- [ ] **Step 4:** Jest → PASS.
- [ ] **Step 5:** Commit `feat(monitoring): endpoint de ítems por fuente`.

---

### Task 4b: Ruta del ticket de backups (equipo + tags) — backend

**Files:**
- Create: `backend/src/monitoring/entities/monitoring-source-settings.entity.ts`
- Create: `backend/src/migrations/1793500000000-MonitoringSourceSettings.ts`
- Create: `backend/src/monitoring/monitoring-settings.service.ts`, `monitoring-settings.controller.ts`, `dto/patch-monitoring-settings.dto.ts`
- Modify: `backend/src/monitoring/monitoring.module.ts`
- Test: `monitoring-settings.service.spec.ts`, `monitoring-settings.controller.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  @Entity('monitoring_source_settings')   // una fila por fuente; forma de unifi_auto_config
  class MonitoringSourceSettings { source: MonitoringSource /* PK */; helpdeskTeamId: number | null; tagIds: number[]; }
  MonitoringSettingsService.get(source: MonitoringSource): Promise<{ source; helpdeskTeamId: number | null; tagIds: number[] }>; // sin fila → { null, [] }
  MonitoringSettingsService.patch(source, dto: { helpdeskTeamId?: number | null; tagIds?: number[] }): Promise<...>; // upsert
  // GET/PATCH /monitoring/settings/:source — solo ADMIN
  ```
- En Fase 1 solo se acepta `BACKUP`; `NETWORK`/`EXPIRATION` → 400 "Se configura en Admin hasta la Fase 2". La tabla ya nace por fuente para que la Fase 2 la complete sin migrar forma.

- [ ] **Step 1: Tests que fallan**
  - `get sin fila → { helpdeskTeamId: null, tagIds: [] }`; `patch hace upsert y devuelve lo guardado`; `patch parcial conserva el campo no enviado`.
  - `source NETWORK → 400`; `source inválido → 400`; controller con `@Roles(ADMIN)`.
- [ ] **Step 2:** Jest → FAIL.
- [ ] **Step 3:** Implementar + migración (`source varchar PK`, `helpdesk_team_id int null`, `tag_ids int[] default '{}'`).
- [ ] **Step 4:** Jest de `src/monitoring` → PASS.
- [ ] **Step 5:** Commit `feat(monitoring): ruta configurable del ticket de backups`.

---

### Task 5: `POST /monitoring/tickets` (abrir ticket manual)

**Files:**
- Create: `backend/src/monitoring/dto/create-monitoring-ticket.dto.ts`
- Modify: `backend/src/monitoring/monitoring.service.ts`, `monitoring.controller.ts`
- Modify: `backend/src/notifications/expiration-tickets.service.ts` (método público nuevo)
- Test: `monitoring.service.spec.ts`, `monitoring.controller.spec.ts`, `expiration-tickets.service.spec.ts`

**Interfaces:**
- Consumes: `getItem` (Task 4); `OdooService.createDeviationTicket(clientId, teamId, tagIds, name, description)`; `UnifiAlertsService.createManualTicket(alertId, siteId, clientId, teamId, tagIds)`; `UnifiAutoConfigService.get()`.
- Produces:
  ```ts
  class CreateMonitoringTicketDto { @IsString() itemId: string; }
  // POST /monitoring/tickets → { odooTicketId: number }   (itemId va en el body: contiene ':')
  MonitoringService.createTicket(itemId: string): Promise<{ odooTicketId: number }>;
  ExpirationTicketsService.createTicketForItem(item: ExpirationItemDto): Promise<number>; // reusa createTicketWithTask
  ```
- Ruteo por fuente:
  - BACKUP → `MonitoringSettingsService.get('BACKUP')` (Task 4b): equipo `helpdeskTeamId ?? odoo_config.supportHelpdeskTeamId`, tags `tagIds`, título `[Backup] {cliente}: {title}`, descripción con los jobs afectados (`{jobName} — {lastResult} — {lastMessage}` uno por línea) → `MonitoringTicketsService.save`.
  - NETWORK → `createManualTicket` con equipo `unifiAutoConfig.helpdeskTeamId ?? supportHelpdeskTeamId` y `unifiAutoConfig.tagIds`.
  - EXPIRATION → `createTicketForItem` con equipo `typeConfig.helpdeskTeamId ?? supportHelpdeskTeamId` (crea también la Task `EXPIRATION_CONTROL`, igual que el cron).

- [ ] **Step 1: Tests que fallan**
  - `ítem que ya tiene odooTicketId → 409 y OdooService no se llama` (Review Focus 4).
  - `ítem inexistente → 404`; `ítem OK o UPCOMING → 400 "Solo se abren tickets de ítems activos"`.
  - `ítem con clientId null → 400 "El cliente no está vinculado en InfraOps"` (Review Focus 3).
  - `sin equipo resuelto → 400 "No hay equipo de Odoo configurado para {fuente}"`.
  - Por fuente: backup usa equipo y tags de la ruta configurada (y cae a Soporte sin tags si no hay ruta), guarda fila en monitoring_tickets con el itemId; network llama createManualTicket con alertId sin prefijo; expiration llama createTicketForItem.
  - `createTicketForItem` con fila existente con odooTicketId → 409.
- [ ] **Step 2:** Jest → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Jest de `src/monitoring` y `src/notifications` → PASS.
- [ ] **Step 5:** Commit `feat(monitoring): abrir ticket manual desde monitoreo`.

---

### Task 6: Frontend — modelos, servicio HTTP y utilidades de vista

**Files:**
- Create: `frontend/src/app/core/models/monitoring.models.ts` (espejo de los DTOs de Task 1)
- Create: `frontend/src/app/core/services/monitoring.service.ts`
- Create: `frontend/src/app/features/monitoring/monitoring-view.utils.ts`
- Test: `frontend/src/app/core/services/monitoring.service.spec.ts`, `frontend/src/app/features/monitoring/monitoring-view.utils.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  class MonitoringService {
    getSource(source: 'backup' | 'network' | 'expiration'): Observable<MonitoringSourceResult>;
    createTicket(itemId: string): Observable<{ odooTicketId: number }>;
  }
  type MonitoringMode = 'active' | 'upcoming' | 'all';
  interface MonitoringFilters { mode: MonitoringMode; sources: MonitoringSource[]; onlyNoTicket: boolean; severity: 'CRIT' | 'WARN' | null; query: string; }
  interface ClientGroup { key: string; clientName: string; items: MonitoringItem[]; worst: MonitoringSeverity; sources: MonitoringSource[]; noTicketCount: number; }
  interface MonitoringKpis { crit: number; critClients: number; warn: number; warnClients: number; noTicket: number; oldest: MonitoringItem | null; upcoming: number; okClients: number; }
  function filterItems(items: MonitoringItem[], f: MonitoringFilters): MonitoringItem[];
  function groupByClient(items: MonitoringItem[]): ClientGroup[];
  function computeKpis(items: MonitoringItem[], sources: MonitoringSource[]): MonitoringKpis;
  function sourceCounts(items: MonitoringItem[], mode: MonitoringMode, query: string): Record<MonitoringSource, number>;
  ```

- [ ] **Step 1: Tests que fallan** (matchers compatibles: `toBe`, `toEqual`, `toBeNull`)
  - `filterItems`: modo active excluye UPCOMING/OK; upcoming solo UPCOMING; all todo; `onlyNoTicket` deja solo activos sin ticket; `severity` CRIT; `query` busca en clientName/title/subtitle/provider sin distinguir mayúsculas.
  - `groupByClient`: clave `clientId ?? 'name:' + clientName`; orden por peor severidad (CRIT<WARN<UPCOMING<OK) → cantidad desc → `since` más viejo; ítems dentro ordenados igual.
  - `computeKpis`: cuenta solo CRIT/WARN de las fuentes elegidas; `okClients` = clientes con ítems OK y sin ningún activo; `oldest` = activo con `since` más viejo (los de vencimiento vencidos cuentan desde expireDate).
  - Servicio: `getSource('backup')` hace GET `/monitoring/sources/backup`; `createTicket` hace POST `/monitoring/tickets` con `{ itemId }`.
- [ ] **Step 2:** `npx ng test --watch=false --include="src/app/**/monitoring*.spec.ts"` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(monitoring): modelos, servicio y utilidades de vista`.

---

### Task 7: Página `/monitoreo` (KPIs, toolbar, por cliente / lista)

**Files:**
- Create: `frontend/src/app/features/monitoring/monitoring.module.ts`, `monitoring-routing.module.ts`
- Create: `frontend/src/app/features/monitoring/monitoring.component.{ts,html,scss,spec.ts}`
- Create: `frontend/src/app/features/monitoring/components/monitoring-item-row/monitoring-item-row.component.{ts,html,scss,spec.ts}`
- Modify: `frontend/src/app/app-routing.module.ts` (ruta `monitoreo`, lazy)
- Modify: `frontend/src/app/core/shell/shell.component.ts` + `.html` (nav "Monitoreo" antes de Vencimientos, ícono SVG pulso del mockup) + `shell.component.spec.ts`

**Interfaces:**
- Consumes: Task 6.
- Produces:
  ```ts
  // MonitoringItemRowComponent
  @Input() item: MonitoringItem; @Input() showClient = false; @Input() selected = false;
  @Output() itemSelected = new EventEmitter<MonitoringItem>();
  // MonitoringComponent (estado)
  items: MonitoringItem[]; sourceErrors: Partial<Record<MonitoringSource, string>>; loading: Record<MonitoringSource, boolean>;
  filters: MonitoringFilters; view: 'client' | 'list'; selectedId: string | null;
  ```
- Material: `MatButtonToggleModule` (modo y vista), `MatChipsModule` (fuentes), `MatCheckboxModule`, `MatFormFieldModule` + `MatInputModule` (buscador), `MatExpansionModule` (grupos por cliente; abiertos por defecto los de peor severidad CRIT), `MatProgressSpinnerModule`, `MatButtonModule`, `MatTooltipModule`.

- [ ] **Step 1: Tests que fallan**
  - `pide las 3 fuentes en paralelo y renderiza a medida que llegan` (cada una con su propio subscribe, no forkJoin).
  - `si una fuente responde ok:false o error HTTP, muestra "Sin lectura de {Backups|Red|Vencimientos}" y las demás se ven` (Review Focus 1).
  - `click en KPI Críticos aplica severity CRIT; segundo click la quita`; `KPI Próximos cambia a modo upcoming`.
  - `toggle Lista muestra columna Cliente`; `sin resultados muestra el estado vacío "Nada pendiente con estos filtros."`.
  - `nota de horizonte "N vencimientos fuera del umbral" visible solo en modo active con Vencimientos elegido`.
  - Row: `muestra ×N si count > 1`, `"sin ticket" si activo sin odooTicketId`, `"#18342" si tiene`.
  - Shell: `navItems incluye { route: '/monitoreo', label: 'Monitoreo' }`.
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Implementar siguiendo `monitoreo-v2.html` (KPI strip y chips con el mismo patrón visual que `/tasks` y `/notifications`).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(monitoring): vista /monitoreo por cliente y lista`.

---

### Task 8: Extraer tabla de jobs a `shared/`

**Files:**
- Move: `frontend/src/app/features/backups/models/backup.models.ts` → `frontend/src/app/core/models/backup.models.ts` (actualizar imports)
- Create: `frontend/src/app/shared/components/backup-jobs-table/backup-jobs-table.component.{ts,html,scss,spec.ts}`
- Modify: `frontend/src/app/features/backups/components/backup-client-drawer/*` (usa el componente nuevo)
- Modify: `frontend/src/app/shared/shared.module.ts`

**Interfaces:**
- Produces: `BackupJobsTableComponent` — `@Input() jobs: BackupJobStatus[]; @Input() highlightJobIds: string[] = [];` (mueve tal cual la `mat-table`, expansión de mensajes, items M365 y `rowClass` del drawer actual).

- [ ] **Step 1:** Mover los tests de tabla de `backup-client-drawer.component.spec.ts` a `backup-jobs-table.component.spec.ts` y agregar `resalta las filas de highlightJobIds`. → FAIL.
- [ ] **Step 2:** Extraer; el drawer de backups solo pasa `jobs`.
- [ ] **Step 3:** Specs de `backups` y `shared/components/backup-jobs-table` → PASS (sin regresión en `/backups`).
- [ ] **Step 4:** Commit `refactor(backups): tabla de jobs como componente compartido`.

---

### Task 9: Drawer de Monitoreo + "Abrir ticket"

**Files:**
- Create: `frontend/src/app/features/monitoring/components/monitoring-drawer/monitoring-drawer.component.{ts,html,scss,spec.ts}`
- Modify: `monitoring.component.{ts,html,spec.ts}`, `monitoring.module.ts` (importa `SharedModule`)

**Interfaces:**
- Consumes: `BackupJobsTableComponent` (Task 8), `MonitoringService.createTicket` (Task 6), `OdooUrlService` (link "Ver en Odoo").
- Produces:
  ```ts
  @Input() item: MonitoringItem; @Input() related: MonitoringItem[];   // mismo cliente, otras señales
  @Output() ticketCreated = new EventEmitter<{ itemId: string; odooTicketId: number }>();
  @Output() relatedSelected = new EventEmitter<MonitoringItem>();
  @Output() drawerClosed = new EventEmitter<void>();
  ```
- Contenido por `detail.kind`: BACKUP → `<app-backup-jobs-table [jobs] [highlightJobIds]="affectedJobIds">`; NETWORK → site, equipo, modelo, tipo, mensaje; EXPIRATION → ítem, vence, días, "Umbral: N días". Siempre: estado, desde, "Se resuelve solo cuando…" (texto por fuente del mockup), ticket, "Más de {cliente}".

- [ ] **Step 1: Tests que fallan**
  - `ítem activo sin ticket muestra botón "Abrir ticket"; OK/UPCOMING no muestra sección ticket`.
  - `click en Abrir ticket llama createTicket una vez, deshabilita el botón hasta la respuesta y emite ticketCreated` (Review Focus 4).
  - `error 409/400 muestra el mensaje del backend en snackbar y rehabilita el botón`.
  - Padre: `onTicketCreated actualiza items[idx] = { ...item, odooTicketId } sin volver a pedir las fuentes`.
  - `Escape o botón cerrar emite drawerClosed`.
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Suite frontend completa `npx ng test --watch=false` → PASS. Backend completo `cd backend && npx jest` → PASS.
- [ ] **Step 5:** Commit `feat(monitoring): drawer con detalle por fuente y abrir ticket`.

---

### Task 9b: Configuración → Ruta del ticket (frontend)

**Files:**
- Create: `frontend/src/app/features/monitoring/components/monitoring-config/monitoring-config.component.{ts,html,scss,spec.ts}`
- Modify: `frontend/src/app/core/services/monitoring.service.ts` (+spec), `monitoring.component.{ts,html,spec.ts}`, `monitoring.module.ts`

**Interfaces:**
- Consumes: `GET/PATCH /monitoring/settings/:source` (Task 4b); `IntegrationConfigService.getHelpdeskTeams()` / `getHelpdeskTags()`.
- Produces: `MonitoringService.getSettings(source)` / `patchSettings(source, dto)`; botón "Configuración" en el header de `/monitoreo`, visible solo ADMIN, que alterna bandeja ↔ configuración (como el mockup).
- Contenido: pestañas Backups / Red / Vencimientos. Backups → franja "Ruta del ticket" del mockup con `mat-select` de equipo (opción vacía = "Soporte (por defecto)") y `mat-select multiple` de tags, guardado al cambiar. Red y Vencimientos → texto "Por ahora se configura en Admin → Alertas / Vencimientos" con link (el catálogo de señales llega en Fase 2).

- [ ] **Step 1: Tests que fallan**
  - `no ADMIN no ve el botón Configuración`.
  - `carga equipos, tags y settings de BACKUP y los muestra seleccionados`.
  - `cambiar equipo llama patchSettings('BACKUP', { helpdeskTeamId }) y actualiza el estado local con la respuesta, sin recargar`.
  - `error al guardar muestra snackbar y vuelve al valor anterior`.
- [ ] **Step 2:** → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(monitoring): configurar equipo y tags del ticket de backups`.

---

### Task 10: Documentación

**Files:**
- Modify: `docs/manual-usuario.md` (sección "Monitoreo": modos, filtros, por cliente/lista, abrir ticket; aclarar que las vistas viejas conviven hasta la Fase 3)
- Modify: `CLAUDE.md` (en "Vistas definidas" agregar `/monitoreo` como la vista que va a reemplazar a `/backups`, `/alertas` y `/notifications`)

- [ ] **Step 1:** Escribir ambas secciones.
- [ ] **Step 2:** Commit `docs(monitoring): manual y CLAUDE.md fase 1`.
- [ ] **Step 3:** Prueba manual con `npm start` (back + front) contra datos reales: las 3 fuentes cargan, filtros, drawer, abrir ticket de un backup de prueba.

---

## Fases siguientes (planes aparte)

**Fase 2 — Catálogo de señales + tickets automáticos.** Tablas `monitoring_signal_rules` (severidad, umbral, ticket auto, persistencia en min, textos) · `monitoring_signal_client_overrides` (umbral / sin ticket auto / no aplicar) · completar `monitoring_source_settings` (ya creada en Fase 1 para BACKUP) con Red y Vencimientos, con la misma forma que `deviation-rules`. Los builders leen la config efectiva en vez de los defaults. Cron cada 5 min que abre tickets automáticos con "si persiste N min", reemplazando `UnifiCronService` y el cron de vencimientos (manteniendo la regla 6: sin alud de backlog al activar). Señal nueva `backup.consecutive` usando `veeam_daily_snapshots`. Línea "N ítems se resolvieron solos en las últimas 24 h" (requiere historial de ítems, que el cron de esta fase ya mantiene). UI: Configuración → pestañas por fuente con el catálogo (solo ADMIN). Migración que copia la config actual (`unifi_auto_config`, `expirationsTypeConfigs`) al catálogo.

**Fase 3 — Alcance dentro del módulo y retiro de vistas.** Configuración → Alcance (clientes de backup con filtro por tipo + buscador, sites UniFi) movida desde Admin · redirects `/backups`, `/alertas`, `/notifications` → `/monitoreo?source=…` · borrar esas vistas y sus secciones de Admin (las credenciales quedan en Integraciones) · badge del sidebar = críticos sin ticket · actualizar CLAUDE.md (mapeos por cliente ya no en Admin), manual y proponer el update a la cadena de mail de automatización.
