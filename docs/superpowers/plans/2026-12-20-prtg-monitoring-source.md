# Fuente PRTG en Monitoreo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convertir cada alarma de PRTG en un ítem de `/monitoreo` asignado a su cliente, con ticket automático en Odoo (opt-in) que InfraOps nunca cierra.

**Architecture:** Nueva fuente `PRTG` dentro de `backend/src/monitoring`. Un cron de 1 min lee de PRTG solo los sensores en alarma y el estado de los probes, arma los ítems con un builder puro (absorción device/probe, sin cliente, silenciados) y guarda la foto en memoria; un servicio de ticketing decide aperturas (filtro de picos, backlog, agrupación por cliente, cobertura por padre) y el ciclo de vida (notas de recuperación/rebote/escalada, liberación al cerrarse en Odoo). Mapeo cliente ↔ probe y sensores silenciados en un módulo `prtg/` nuevo; UI en Monitoreo, Admin e Integraciones.

**Tech Stack:** NestJS 10 · TypeORM (migraciones, `synchronize:false`) · `@nestjs/schedule` · axios · Jest (backend) · Angular 19 + Material · Karma/Jasmine (frontend).

**Spec:** `docs/superpowers/specs/2026-12-20-prtg-monitoring-source-design.md`

## Global Constraints

- Branch: proponer `feature/prtg-monitoring` y acordarlo con Leandro **antes del primer edit de código** (CLAUDE.md). No worktrees.
- TDD obligatorio: test antes que implementación. Backend: `cd backend && npx jest <path>`. Frontend: `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless --include="<glob>"` (Karma/Jasmine, no jest).
- Código en inglés; commits y docs en español; commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Nunca cerrar tickets de Odoo desde InfraOps. Nunca abrir ticket por "PRTG no responde".
- Umbrales: los de PRTG. InfraOps no redefine umbrales de sensores.
- Ticket automático **apagado por defecto** en dos niveles: por señal (`autoTicket` false, default del registry hoy) y por probe (`auto_ticket` false).
- Estados PRTG (`status_raw`): 5 Down y 14 Down parcial → CRIT · 4 Warning → WARN · 13 Down reconocido → CRIT con `acknowledged: true` (nunca ticket) · 1 Unknown, 3 Up, 7 Paused, 10 Unusual → ignorados.
- Ids de ítem: `PRTG:<clientId|none>:sensor:<objid>` · `PRTG:<clientId|none>:device:<deviceObjid>` · `PRTG:<clientId|none>:probe:<probeObjid>` · fila sintética de ticket agrupado `PRTG:<clientId>:group:<epochMs>`.
- Ventana de agrupación fija: **10 min**. Chequeo de tickets cerrados en Odoo: cada **15 min**. Aviso de PRTG caído tras **3** lecturas fallidas seguidas.
- Ticket cerrado = stage con `fold = true` en Odoo (Solved/Cancelled; ver `docs/odoo/api.md`).
- Angular: sin standalone, solo Material, `appearance="outline"`, `app-card-shell` en el drawer, `app-dialog-shell` en popups, `ToastService`, formato `dr-*` + `_admin-list.scss` en Admin.
- No guardar inventario de InfraDoc (no aplica: PRTG no es InfraDoc, pero tampoco se persiste inventario PRTG salvo la etiqueta del ticket y el nombre del sensor silenciado/probe mapeado).

## Review Focus

1. **`attachOpenTickets` de Backups resuelve filas de PRTG**: hoy filtra todas las filas abiertas de `monitoring_tickets`; una lectura de Backups marcaría `resolved_at` en tickets PRTG. Esperado: solo toca filas `BACKUP:` → test en Task 4.
2. **Lectura de PRTG fallida en medio de un incidente**: no debe recuperar, anotar, ni borrar first-seen. Esperado: no pasa nada salvo el aviso → test en Task 8.
3. **Cron solapado** (una corrida tarda > 1 min por Odoo lento): dos corridas abrirían tickets dobles. Esperado: una corrida en vuelo bloquea la siguiente → test en Task 8.
4. **Odoo cae al abrir un ticket a mitad de una ráfaga**: los demás ítems siguen; el que falló se reintenta la próxima corrida (no queda marcado como ticketeado) → test en Task 7.
5. **Cliente con dos probes (ONDRA)**: agrupación y conteo por cliente, no por probe → test en Task 7.

---

### Task 1: Credenciales PRTG en Integraciones (backend)

**Files:**
- Create: `backend/src/integration-config/entities/prtg-config.entity.ts`, `backend/src/integration-config/dto/prtg-integration-config.dto.ts`, `backend/src/migrations/1794600000000-PrtgConfig.ts`
- Modify: `backend/src/integration-config/integration-config.service.ts`, `integration-config.controller.ts`, `integration-config.module.ts`
- Test: `integration-config.service.spec.ts`, `integration-config.controller.spec.ts`

**Interfaces:**
- Produces: tabla `prtg_config` (fila única id=1: `url`, `api_token` cifrado, `reject_unauthorized` bool default false, `updated_at`, `updated_by`). `IntegrationConfigService.getPrtg(): Promise<PrtgIntegrationConfigResponseDto>` (token enmascarado con `MASK`), `patchPrtg(dto, user)`, `getPrtgDecrypted(): Promise<{ url: string; apiToken: string; rejectUnauthorized: boolean }>` (lanza `BadRequestException('PRTG no está configurado')` si falta url/token). Endpoints `GET/PATCH /integration-config/prtg` (ADMIN) con el mismo `AuditConfigChangeInterceptor` que el resto.

- [ ] **Step 1:** Tests: `getPrtg` sin fila devuelve url vacía y token `MASK`; `patchPrtg` cifra el token y no lo pisa si llega `MASK`; `getPrtgDecrypted` devuelve el token descifrado y lanza si no hay config. Copiar el patrón de los tests de JetBackup.
- [ ] **Step 2:** Correr `npx jest src/integration-config` → FAIL.
- [ ] **Step 3:** Implementar entidad, migración, DTOs y métodos siguiendo JetBackup (`jetbackup-config.entity.ts`, `getJetbackup*`).
- [ ] **Step 4:** `npx jest src/integration-config` → PASS.
- [ ] **Step 5:** Commit `feat(integration-config): credenciales de PRTG`.

### Task 2: Cliente de la API de PRTG + explore + doc (checkpoint con PRTG real)

**Files:**
- Create: `backend/src/integrations/prtg/prtg-api.service.ts`, `prtg.types.ts`, `prtg-integration.module.ts`, `prtg-api.service.spec.ts`, `backend/src/scripts/prtg-explore.ts`, `docs/prtg/api.md`
- Modify: `backend/package.json` (script `"prtg:explore": "ts-node src/scripts/prtg-explore.ts"`), `integration-config.controller.ts` (`POST /integration-config/prtg/test`)

**Interfaces:**
- Consumes: `IntegrationConfigService.getPrtgDecrypted()` (Task 1).
- Produces (`prtg.types.ts`):
  ```ts
  export interface PrtgAlarmSensor { objid: number; name: string; deviceObjid: number; deviceName: string;
    group: string; probeObjid: number; probeName: string; statusRaw: number; message: string;
    lastValue: string; downSince: string | null; tags: string[]; }
  export interface PrtgProbe { objid: number; name: string; connected: boolean; }
  ```
  `PrtgApiService.getAlarmSensors(): Promise<PrtgAlarmSensor[]>` (solo `status_raw` 4, 5, 13, 14) · `getProbes(): Promise<PrtgProbe[]>` · `testConnection(): Promise<{ ok: boolean; message: string }>` · `sensorUrl(objid: number): Promise<string>` (`<url>/sensor.htm?id=<objid>`). Timeout 15 s; `https.Agent({ rejectUnauthorized })`; auth `apitoken`. Referencia: `E:\develop\ondra-monitor\dashboardViewer-backend\src\modules\prtg\prtg.client.ts`.

- [ ] **Step 1:** Escribir `prtg-explore.ts` (solo GET; mismo armado que `veeam-explore.ts`): imprime probes con su estado de conexión, sensores con `filter_status=4,5,13,14` (columnas `objid,name,device,parentid,group,probe,status,status_raw,message,lastvalue,downtimesince,tags`), y para un device con ping el `parentid`/tags del sensor ping. JSON completos a `os.tmpdir()/infraops-prtg-explore`.
- [ ] **Step 2: CHECKPOINT — pedir a Leandro que cargue credenciales y corra `cd backend && npm run prtg:explore`.** Verificar y documentar en `docs/prtg/api.md`: (a) cómo se pide el filtro multi-estado, (b) qué campo da el objid del device y del probe de cada sensor (`parentid` es el device; el probe objid puede requerir `content=probenodes` o `content=devices`), (c) cómo se ve un probe desconectado (campo y valores) y qué devuelven sus sensores, (d) que el tag `pingsensor` existe en los ping. **Si algo difiere de este plan, frenar y ajustar Task 5 antes de seguir.**
- [ ] **Step 3:** Tests de `PrtgApiService` con axios mockeado: mapea filas crudas a `PrtgAlarmSensor` (tags string → array por espacios; `downtimesince` vacío → null); descarta `status_raw` fuera de {4,5,13,14}; `getProbes` mapea `connected` según lo verificado en Step 2; error HTTP → rechaza con mensaje legible.
- [ ] **Step 4:** `npx jest src/integrations/prtg` → FAIL; implementar; → PASS.
- [ ] **Step 5:** Commit `feat(prtg): cliente de la API de PRTG + explore + doc`.

### Task 3: Módulo `prtg/` — mapeo probe ↔ cliente y sensores silenciados

**Files:**
- Create: `backend/src/prtg/entities/prtg-probe-client.entity.ts`, `prtg-muted-sensor.entity.ts`, `backend/src/prtg/prtg-probes.service.ts`, `prtg-mutes.service.ts`, `prtg.controller.ts`, `prtg.module.ts`, `dto/prtg.dto.ts`, specs; `backend/src/migrations/1794700000000-PrtgProbesAndMutes.ts`
- Modify: `backend/src/app.module.ts`

**Interfaces:**
- Produces:
  - `prtg_probe_clients`: `id uuid`, `probe_objid int UNIQUE`, `probe_name varchar`, `client_id uuid`, `auto_ticket bool default false`, `auto_ticket_since timestamptz null`, `created_at`.
  - `prtg_muted_sensors`: `sensor_objid int PK`, `sensor_name varchar`, `device_name varchar`, `reason varchar null`, `muted_by uuid`, `muted_at timestamptz default now()`.
  - `PrtgProbesService`: `findAll()`, `getAvailableProbes(): Promise<(PrtgProbe & { clientId: string | null })[]>`, `create({ probeObjid, probeName, clientId })`, `update(id, { autoTicket?: boolean; clientId?: string })` — pasar `autoTicket` a true setea `auto_ticket_since = now()` (mismo criterio que activar una señal), `remove(id)`, `clientByProbe(): Promise<Map<number, { clientId: string; autoTicket: boolean; autoTicketSince: Date | null }>>`.
  - `PrtgMutesService`: `findAll()`, `mute(sensorObjid, sensorName, deviceName, reason, userId)`, `unmute(sensorObjid)`, `mutedIds(): Promise<Set<number>>`.
  - Rutas `/prtg/probes` (GET ADMIN/TL; `available`, POST, PATCH, DELETE ADMIN) y `/prtg/mutes` (GET ADMIN/TL; POST/DELETE ADMIN/TL).

- [ ] **Step 1:** Tests: probe ya mapeado → `ConflictException`; activar `autoTicket` setea `autoTicketSince`, desactivarlo no lo borra; `getAvailableProbes` marca `clientId` de los ya mapeados; `mute` dos veces no duplica; roles de cada ruta en el spec del controller.
- [ ] **Step 2:** `npx jest src/prtg` → FAIL; implementar (patrón `unifi-sites.*`); → PASS.
- [ ] **Step 3:** Commit `feat(prtg): mapeo probe-cliente y sensores silenciados`.

### Task 4: Plomería de Monitoreo para la fuente PRTG

**Files:**
- Modify: `monitoring/dto/monitoring-item.dto.ts`, `monitoring/monitoring-signals.registry.ts`, `monitoring/monitoring-signal-rules.service.ts`, `monitoring/monitoring-signal-rules.controller.ts`, `monitoring/monitoring-ticket-defaults.ts`, `monitoring/monitoring-tickets.service.ts`, `monitoring/entities/monitoring-ticket.entity.ts`, `ticket-log/odoo-ticket-log.entity.ts`, `monitoring/monitoring.controller.ts`
- Create: `backend/src/migrations/1794800000000-MonitoringTicketsPrtg.ts`
- Test: specs de cada archivo modificado

**Interfaces:**
- Produces:
  - `MonitoringSource = 'BACKUP' | 'NETWORK' | 'EXPIRATION' | 'PRTG'`; `CatalogSource = 'BACKUP' | 'NETWORK' | 'PRTG'`; `TicketLogSource` suma `'PRTG'`; `MONITORING_TICKET_DEFAULTS.PRTG = { title: '[PRTG] {cliente}: {señal}', description: '{detalle}' }`.
  - `PrtgItemDetail`:
    ```ts
    { kind: 'PRTG'; level: 'sensor' | 'device' | 'probe'; probeObjid: number; probeName: string;
      deviceObjid: number | null; deviceName: string | null; sensorObjid: number | null; sensorName: string | null;
      group: string | null; message: string; lastValue: string | null; prtgUrl: string | null;
      acknowledged: boolean; muted: boolean; absorbed: PrtgAbsorbedAlarm[]; absorbedItemIds: string[];
      state: 'ACTIVE' | 'RECOVERED' | 'TICKET_CLOSED'; recoveredAt: string | null; }
    // PrtgAbsorbedAlarm = { sensorName: string; deviceName: string; severity: 'CRIT' | 'WARN'; message: string }
    ```
  - Señales (todas `valueType: 'number'`; el umbral es minutos de filtro de picos, salvo `multiple_alerts`):
    | key | severidad | phrase | default |
    |---|---|---|---|
    | `prtg.sensor_down` | CRIT | `Abrir ticket si sigue en alarma más de` / `min` | 3 |
    | `prtg.sensor_warning` | WARN | ídem | 3 |
    | `prtg.device_down` | CRIT | ídem | 3 |
    | `prtg.probe_disconnected` | CRIT | ídem | 3 |
    | `prtg.multiple_alerts` | CRIT | `Agrupar en un ticket si un cliente suma más de` / `alertas en 10 min` | 5 |
    Labels: "Sensor en Down", "Sensor en Warning", "Device caído", "Probe sin conexión", "Múltiples alertas de un cliente".
  - `monitoring_tickets` suma `recovered_at timestamptz null` y `label jsonb null` (`PrtgTicketLabel = { clientName; probeName; deviceName; sensorName; message; signalKey; level; absorbedItemIds: string[]; probeObjid: number; deviceObjid: number | null }`). Entidad actualizada.
  - `MonitoringTicketsService`: `attachOpenTickets` **solo considera filas con `itemId` que empieza con `BACKUP:`** (Review Focus 1); nuevos `findOpenByPrefix(prefix: string): Promise<MonitoringTicket[]>`, `saveCovering(itemId, clientId, odooTicketId, label): Promise<MonitoringTicket>`, `setRecovered(ids: string[], at: Date | null)`, `updateLabel(id, label)`, `resolveByOdooTicket(odooTicketIds: number[], at: Date)`.
  - El controller acepta `prtg` en `sources/:source`. `getCatalog('PRTG')` y el PATCH de reglas aceptan PRTG; los overrides por cliente responden `BadRequestException('PRTG no usa excepciones por cliente')`.

- [ ] **Step 1:** Tests: (a) `attachOpenTickets` con lectura OK de Backups no resuelve una fila abierta `PRTG:…`; (b) `getCatalog('PRTG')` devuelve las 5 señales con `thresholdNumber` 3/3/3/3/5 y `autoTicket:false`; (c) `resolve('prtg.sensor_down', id)` devuelve threshold 3 sin regla guardada; (d) crear override para una señal PRTG → 400; (e) `GET /monitoring/sources/prtg` llega al service con `'PRTG'`.
- [ ] **Step 2:** `npx jest src/monitoring src/ticket-log` → FAIL; implementar (incluye migración); → PASS. Ajustar `getCatalogSignalOrNull` para incluir PRTG.
- [ ] **Step 3:** Commit `feat(monitoring): fuente PRTG en registry, catálogo y tickets`.

### Task 5: Builder de ítems PRTG (puro)

**Files:**
- Create: `backend/src/monitoring/builders/prtg-items.builder.ts`, `prtg-items.builder.spec.ts`

**Interfaces:**
- Consumes: `PrtgAlarmSensor`, `PrtgProbe` (Task 2); `PrtgItemDetail`, `MonitoringItemDto` (Task 4).
- Produces:
  ```ts
  export interface PrtgBuildInput {
    sensors: PrtgAlarmSensor[]; probes: PrtgProbe[];
    clientByProbe: Map<number, { clientId: string; clientName: string }>;
    muted: Set<number>; resolve: SignalResolver; sensorUrl: (objid: number) => string;
  }
  export function buildPrtgItems(input: PrtgBuildInput): MonitoringItemDto[];
  ```
  Reglas, en orden:
  1. Probe con `connected:false` → un ítem `level:'probe'`, señal `prtg.probe_disconnected`; todas las alarmas de ese probe van a `absorbed` y sus ids a `absorbedItemIds`.
  2. Device cuyo sensor con tag `pingsensor` está en 5/14 → un ítem `level:'device'`, `prtg.device_down`; las otras alarmas del device se absorben.
  3. El resto → un ítem por sensor: 5/14/13 → `prtg.sensor_down` CRIT (13 con `acknowledged:true`), 4 → `prtg.sensor_warning` WARN.
  4. Probe sin cliente → `clientId:null`, `clientName:'Sin cliente'`, id con `none`.
  5. Señal deshabilitada (`resolve(...).enabled === false`) → el ítem no se genera.
  6. `muted` = sensor (o sensor ping del device) en el set. `since` = `downSince` más antiguo del grupo. `state:'ACTIVE'`, `count` = 1 + absorbidas, `odooTicketId:null` (lo completa Task 8).
  Títulos: sensor → `"<sensor> · <device>"`, device → `"Device <device> caído"`, probe → `"Probe <probe> sin conexión"`; subtítulo = mensaje de PRTG.

- [ ] **Step 1:** Tests, uno por regla: probe desconectado absorbe 3 sensores de 2 devices → 1 ítem con `count` 4 y `absorbedItemIds` con los 3 ids de sensor; ping Down + disco Warning en el mismo device → 1 ítem device; disco Warning sin ping caído → ítem sensor WARN; status 13 → CRIT `acknowledged`; probe sin mapear → `PRTG:none:sensor:<id>`; señal warning deshabilitada → sin ítem; sensor silenciado → `muted:true`; dos probes del mismo cliente → ítems con el mismo `clientId`.
- [ ] **Step 2:** `npx jest src/monitoring/builders/prtg-items` → FAIL; implementar; → PASS.
- [ ] **Step 3:** Commit `feat(monitoring): builder de ítems PRTG`.

### Task 6: Odoo — nota de sistema y tickets cerrados

**Files:**
- Modify: `backend/src/integrations/odoo/odoo.service.ts`, `odoo.service.spec.ts`

**Interfaces:**
- Produces: `postSystemNote(ticketId: number, note: string): Promise<void>` (`message_post` nota interna `mail.mt_note`, autor = usuario de sistema, sin `author_id`) · `getClosedTicketIds(ticketIds: number[]): Promise<number[]>` (lee `helpdesk.ticket` `id, stage_id`; cerrado = stage con `fold = true`; lista vacía → `[]` sin llamar a Odoo).

- [ ] **Step 1:** Tests con `systemRpc.callKw` mockeado: nota sin `author_id`; `getClosedTicketIds([1,2,3])` con stages fold {10:true, 11:false} devuelve solo los de stage 10; `[]` no llama RPC.
- [ ] **Step 2:** FAIL → implementar → PASS (`npx jest src/integrations/odoo/odoo.service`).
- [ ] **Step 3:** Commit `feat(odoo): nota de sistema y consulta de tickets cerrados`.

### Task 7: Ticketing PRTG — aperturas

**Files:**
- Create: `backend/src/monitoring/prtg/prtg-ticketing.service.ts`, `prtg-ticketing.service.spec.ts`

**Interfaces:**
- Consumes: `MonitoringFirstSeenService.sync/markTicketed`, `MonitoringTicketsService` (Task 4), `PrtgProbesService.clientByProbe` (Task 3), `EffectiveMonitoringRules`, `MonitoringSettingsService.get('PRTG')`, `OdooService.createDeviationTicket`, `postSystemNote` (Task 6), `TicketLogService.record`.
- Produces: `PrtgTicketingService.openTickets(items: MonitoringItemDto[], rules: EffectiveMonitoringRules, now: Date): Promise<void>` y `openManual(item, rules, userId): Promise<{ odooTicketId: number }>`.

**Reglas (decisiones que el código debe respetar):**
- **First-seen por señal:** la clave de first-seen es `${item.id}#${item.signalKey}`, sincronizada con `firstSeen.sync('PRTG', keys, now)`. Así Warning → Down es una entrada nueva para la señal Down (filtro de picos y backlog se evalúan de nuevo). El ticket se indexa por `item.id` (sin señal).
- **Elegible** si: `clientId` no null · `!acknowledged` · `!muted` · sin fila abierta para `item.id` · `rule.autoTicket` · equipo resuelto (`settings.helpdeskTeamId ?? supportHelpdeskTeamId`) · probe con `autoTicket` (**salvo** `level:'probe'`) · `now − firstSeenAt ≥ threshold` min · `autoTicketedAt === null` · backlog: `windowStartAt ≥ max(rule.autoTicketSince, probe.autoTicketSince)` cuando esos no son null (para `level:'probe'` solo el de la regla).
- **Cobertura (antes de abrir):** un ítem elegible queda cubierto por una fila abierta existente si (a) es un padre (device/probe) y alguna de sus `absorbedItemIds` tiene fila abierta → reusa ese `odooTicketId`, nota "Device X caído" / "Probe X sin conexión"; o (b) su id está en `label.absorbedItemIds` de una fila padre abierta, o hay fila padre abierta del mismo device/probe con `recovered_at` dentro de los últimos 10 min → reusa ese ticket. Cubrir = `saveCovering` + `markTicketed`; notas agrupadas por ticket en una sola `postSystemNote` por corrida.
- **Agrupación por cliente:** si existe fila abierta `PRTG:<clientId>:group:<epoch>` con `createdAt` < 10 min → los elegibles no cubiertos de ese cliente se suman a ese ticket (nota con la lista). Si no, contar ítems del cliente con `firstSeenAt` en los últimos 10 min (elegibles + ya ticketeados automáticamente en esa ventana); si el conteo **>** threshold de `prtg.multiple_alerts` y esa señal tiene `autoTicket` → un ticket "Múltiples alertas en <cliente>" (fila sintética de grupo + `saveCovering` por cada elegible). Si no → un ticket por ítem.
- Ticket individual: título/descr. con `ticketTexts` del registry (`{detalle}` = probe, device, sensor, mensaje, último valor, link PRTG); `createDeviationTicket(clientId, teamId, tagIds, title, description)`; `saveCovering` con `label`; `markTicketed`; `ticketLog.record({ source: 'PRTG', trigger, sourceRef: item.id, … })`.
- Un error de Odoo en un ítem: log y seguir; ese ítem **no** se marca ticketeado (Review Focus 4).
- `openManual`: mismas validaciones que `MonitoringService.createTicket` (activo, con cliente, sin ticket), sin elegibilidad ni agrupación; también `markTicketed`.

- [ ] **Step 1:** Tests: (1) ítem visto hace 2 min con threshold 3 → no abre; a los 3 → abre; (2) señal con autoTicket off → no abre; (3) probe con autoTicket off → no abre un sensor, **sí** abre un ítem `level:'probe'`; (4) ack o muted → no abre; (5) `windowStartAt` anterior a `probe.autoTicketSince` → no abre (backlog); (6) device nuevo cuyo sensor absorbido tiene ticket 77 → no crea ticket, guarda fila del device con 77 y postea 1 nota; (7) 6 ítems elegibles de un cliente con threshold 5 → 1 solo `createDeviationTicket` + fila de grupo + 6 filas cubiertas; (8) con fila de grupo creada hace 4 min, un ítem nuevo del cliente se suma con nota, sin ticket nuevo; con grupo de hace 11 min → ticket propio; (9) ONDRA con 3 ítems en probe A y 3 en probe B, threshold 5 → 1 ticket agrupado (Review Focus 5); (10) `createDeviationTicket` rechaza para el 2º de 3 ítems → 1º y 3º abiertos, 2º sin `markTicketed`; (11) Warning visto hace 1 h sin ticket, pasa a Down → la clave `#prtg.sensor_down` es nueva; abre al cumplir el threshold aunque el Warning fuera backlog.
- [ ] **Step 2:** `npx jest src/monitoring/prtg/prtg-ticketing` → FAIL; implementar; → PASS.
- [ ] **Step 3:** Commit `feat(monitoring): apertura de tickets PRTG con filtro de picos, cobertura y agrupación`.

### Task 8: Poll, ciclo de vida y lectura para Monitoreo

**Files:**
- Create: `backend/src/monitoring/prtg/prtg-snapshot.store.ts`, `prtg-poll.cron.ts`, `prtg-lifecycle.service.ts`, specs
- Modify: `monitoring/monitoring.service.ts` (`getSource('PRTG')`, `lookupItem`/`createTicket` para PRTG), `monitoring/monitoring.module.ts`, `monitoring/monitoring.controller.ts` (`POST /monitoring/prtg/mutes` delegando en `PrtgMutesService`, ADMIN/TL), `app-notifications` (uso)

**Interfaces:**
- Consumes: Tasks 2–7, `AppNotificationsService.create`.
- Produces:
  - `PrtgSnapshotStore`: `set(items: MonitoringItemDto[], readAt: Date)`, `fail(error: string, at: Date)`, `get(): { ok: boolean; error: string | null; readAt: string | null; failingSince: string | null; items: MonitoringItemDto[] }`, `consecutiveFailures: number`.
  - `PrtgLifecycleService.process(items, rules, now): Promise<void>` y `releaseClosed(now): Promise<void>`.
  - `PrtgPollCron`: `@Cron('* * * * *') poll()` y `@Cron('*/15 * * * *') releaseClosed()`. Flag `running`: si una corrida sigue en vuelo, la siguiente sale sin hacer nada (Review Focus 3).
  - `MonitoringService.getSource('PRTG')` devuelve la foto del store (sin pegarle a PRTG): ítems activos + ítems recuperados armados desde filas abiertas con `recovered_at` (severidad `OK`, `state:'RECOVERED'`, títulos desde `label`) + `odooTicketId` de las filas abiertas; ítems activos con first-seen `autoTicketedAt` y sin fila abierta → `state:'TICKET_CLOSED'`. Filtra clientes inactivos pero **mantiene** `clientId:null` (Sin cliente) solo para PRTG.

**Ciclo de vida (`process`, después de `openTickets`):**
- Recuperación: fila PRTG abierta (no grupo) sin `recovered_at` cuyo `itemId` no está en los ítems y **no** está en `absorbedItemIds` de ningún ítem presente → `setRecovered(now)`; nota "Recuperado HH:MM · estuvo en alarma N min".
- Rebote: fila con `recovered_at` cuyo ítem volvió → `setRecovered(null)`; nota "Volvió a alarma HH:MM".
- Escalada: fila cuyo `label.signalKey` es `prtg.sensor_warning` y el ítem ahora es `prtg.sensor_down` → nota "Pasó a Down"; `updateLabel`.
- Notas de la corrida agrupadas por `odooTicketId` (una `postSystemNote` por ticket); error de nota → log, sin cortar la corrida.
- `releaseClosed`: `getClosedTicketIds` de los `odooTicketId` de filas PRTG abiertas → `resolveByOdooTicket(ids, now)`. Lectura de Odoo fallida → no resuelve nada.

**Poll:** leer probes + sensores + mapeo + mutes + reglas → `buildPrtgItems` → `store.set` → `ticketing.openTickets` → `lifecycle.process`. Si la lectura de PRTG falla: `store.fail`, **sin** first-seen, aperturas ni notas (Review Focus 2); al llegar a 3 fallas seguidas crear **una** notificación `AppNotification` tipo `'PRTG_UNREACHABLE'` con `{ since }`; no repetir hasta que haya una lectura OK.

- [ ] **Step 1:** Tests: (1) lectura fallida → `openTickets`, `process` y `firstSeen.sync` no se llaman, `store.get().ok === false`; (2) 3ª falla seguida crea 1 notificación, la 4ª no, OK + nueva racha de 3 crea otra; (3) corrida en vuelo → la siguiente no llama a la API; (4) sensor desaparece → `setRecovered` + 1 nota; (5) sensor absorbido por un device presente → no se recupera; (6) recuperado vuelve → `setRecovered(null)` + nota; (7) Warning → Down con fila abierta → nota "Pasó a Down"; (8) 2 recuperaciones del mismo ticket agrupado → 1 sola nota con ambas; (9) `releaseClosed` con ticket 77 cerrado → resuelve sus filas; Odoo caído → nada; (10) `getSource('PRTG')` incluye el ítem recuperado con severidad `OK` y no le pega a `PrtgApiService`; (11) ítem activo con `autoTicketedAt` y sin fila abierta → `state:'TICKET_CLOSED'` y no reabre (`openTickets` lo descarta por `autoTicketedAt`).
- [ ] **Step 2:** `npx jest src/monitoring` → FAIL; implementar; → PASS (suite completa de monitoring verde).
- [ ] **Step 3:** Commit `feat(monitoring): poll de PRTG, ciclo de vida de tickets y lectura para /monitoreo`.

### Task 9: Frontend — PRTG en `/monitoreo`

**Files:**
- Modify: `frontend/src/app/core/models/monitoring.models.ts`, `core/services/monitoring-store.service.ts`, `core/services/monitoring.service.ts`, `features/monitoring/monitoring-view.utils.ts`, `features/monitoring/monitoring.component.*`, `features/monitoring/components/monitoring-drawer/*`, `features/monitoring/components/monitoring-item-row/*`
- Create: `features/monitoring/components/prtg-item-detail/prtg-item-detail.component.{ts,html,scss,spec.ts}` (declarado en `MonitoringModule`)

**Interfaces:**
- Consumes: `GET /monitoring/sources/prtg`, `POST /monitoring/prtg/mutes { sensorObjid, sensorName, deviceName, reason? }`, `POST /monitoring/tickets`.
- Produces: `MonitoringSource` suma `'PRTG'`; `PrtgItemDetail` espejo del backend; store con PRTG en `ALL_SOURCES` y **refresco cada 60 s mientras `/monitoreo` está abierto** (solo PRTG); etiqueta de fuente "PRTG".

- [ ] **Step 1:** Specs: (a) store incluye PRTG en `open()`/`refresh()`; (b) `prtg-item-detail` muestra probe/device/sensor/mensaje, link "Ver en PRTG" y la lista de alarmas absorbidas; (c) botón "Silenciar sensor" solo para ADMIN/TL y solo con `sensorObjid`; al confirmar (ConfirmDialog, intent `warn`) llama al endpoint, marca el ítem `muted` localmente (sin recargar) y toast ok; (d) estado `RECOVERED` → chip "Recuperado · ticket abierto"; `TICKET_CLOSED` → "Ticket cerrado · sigue en alarma"; (e) ítems recuperados no cuentan en KPIs Críticos/Adv./Sin ticket; (f) aviso CRIT "PRTG no responde desde HH:MM" cuando la fuente viene `ok:false`.
- [ ] **Step 2:** `npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/{core/services/monitoring-store*,features/monitoring/**}/*.spec.ts"` → FAIL; implementar con `app-card-shell`; → PASS.
- [ ] **Step 3:** Commit `feat(monitoreo): fuente PRTG en la vista y el drawer`.

### Task 10: Frontend — Integraciones PRTG + campana

**Files:**
- Modify: `features/admin/integraciones/integraciones.component.*`, `core/services/integration-config.service.ts`, `core/shell/notification-bell/notification-bell.component.*`, `core/models/notification.models.ts`

**Interfaces:**
- Consumes: `GET/PATCH /integration-config/prtg`, `POST /integration-config/prtg/test`.
- Produces: card PRTG (URL, API token enmascarado, "Aceptar certificado autofirmado", "Probar conexión" → toast ok/error); la campana muestra `PRTG_UNREACHABLE` como "PRTG no responde desde HH:MM" con link a `/monitoreo?source=PRTG`.

- [ ] **Step 1:** Specs: guardar envía token solo si cambió; "Probar conexión" → toast según resultado; la campana renderiza el texto y el link del tipo nuevo sin romper los de vencimientos. Actualizar los mocks de `IntegrationConfigService` en specs existentes (ver memoria de spec-drift).
- [ ] **Step 2:** FAIL → implementar → PASS (`--include` de integraciones y notification-bell).
- [ ] **Step 3:** Commit `feat(admin): integración PRTG y aviso en la campana`.

### Task 11: Frontend — Admin → Por cliente → PRTG

**Files:**
- Create: `features/admin/prtg-probes/prtg-probes.component.{ts,html,scss,spec.ts}`, `prtg-probe-dialog/…`, `core/services/prtg.service.ts`, `core/models/prtg.models.ts`
- Modify: `features/admin/admin-routing.module.ts` (`/admin/prtg`), `admin.module.ts`, sub-nav de `admin-layout` (grupo "Por cliente", debajo de Sites UniFi)

**Interfaces:**
- Consumes: `/prtg/probes*`, `/prtg/mutes*` (Task 3).
- Produces: pantalla formato `dr-*` + `_admin-list.scss`: filas probe → cliente con toggle inline "Ticket automático" (guardado optimista), alta por diálogo (`app-dialog-shell`, `dlg-md`) eligiendo probe disponible + cliente, baja con ConfirmDialog `crit`; card "Sensores silenciados" (nombre, device, quién, cuándo, motivo, "Quitar silencio").

- [ ] **Step 1:** Specs: lista con buscador `matchesSearch`; toggle optimista revierte y toast error si falla; probes ya mapeados aparecen deshabilitados en el diálogo; quitar silencio saca la fila localmente.
- [ ] **Step 2:** FAIL → implementar → PASS (`--include="src/app/features/admin/prtg-probes/**/*.spec.ts"`).
- [ ] **Step 3:** Commit `feat(admin): mapeo de probes PRTG por cliente y sensores silenciados`.

### Task 12: Frontend — tab PRTG en Admin → Monitoreo

**Files:**
- Modify: `features/admin/monitoring-config/monitoring-config.component.{ts,html}` (`TABS` suma `'prtg'`), `monitoring-config/source-rules/source-rules.component.*` (`SOURCE_UI.prtg = { label: 'PRTG', cardTitle: 'PRTG', ticketsOf: 'PRTG', color: 'var(--srv)' }`), `core/models/monitoring-signal-rules.models.ts` (`MonitoringCatalogSource` suma `'prtg'`), `features/admin/signal-rules/signal-rule-row/*` (`@Input() showOverrides = true`)

- [ ] **Step 1:** Specs: `?tab=prtg` abre la tab; `app-source-rules` con `source='prtg'` lista las 5 señales con su frase de umbral; las filas PRTG no muestran el panel de excepciones por cliente.
- [ ] **Step 2:** FAIL → implementar → PASS (`--include="src/app/features/admin/{monitoring-config,signal-rules}/**/*.spec.ts"`).
- [ ] **Step 3:** Commit `feat(admin): tab PRTG en la config de Monitoreo`.

### Task 13: Documentación y cierre

**Files:**
- Modify: `CLAUDE.md` (fuente PRTG en `/monitoreo`, integración PRTG en la tabla de integraciones, tablas `prtg_config`, `prtg_probe_clients`, `prtg_muted_sensors`, columnas nuevas de `monitoring_tickets`, `/admin/prtg`, cron de 1 min), `README.md` si lista integraciones, `frontend/src/assets/docs/` (página de Monitoreo + guía de integraciones: token de PRTG de solo lectura y que la VM de InfraOps llegue al puerto web de PRTG), `docs/prtg/api.md` (completo)

- [ ] **Step 1:** Escribir los cambios de docs.
- [ ] **Step 2:** Suites completas: `cd backend && npx jest` y `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless` → todo verde (reportar fallas preexistentes aparte).
- [ ] **Step 3:** Commit `docs: fuente PRTG en Monitoreo`.
- [ ] **Step 4:** Proponer a Leandro el update para la cadena de mail de automatización (`docs/seguimiento-automatizacion.md`): Proceso / Antes vs Ahora / Herramienta / Métrica (sin inventar números) / Estado.
