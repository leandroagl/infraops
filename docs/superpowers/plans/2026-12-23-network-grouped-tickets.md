# Red/UniFi: tickets agrupados por cliente — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un cliente con varias alertas UniFi recibe un único ticket (o se suman al abierto en las últimas 2 h), con
ticket automático cada 10 min en horario laboral, notas de recuperado y seguimiento del cierre en Odoo.

**Architecture:** La lectura UniFi (`integrations/unifi/unifi-wan-issues.ts`, `unifi/unifi-alerts.service.ts`) pasa a
distinguir alertas en curso y une rachas de WAN contiguas. Un módulo nuevo `monitoring/network/` decide la agrupación
(funciones puras en `network-ticketing.rules.ts`) y la ejecuta (`network-ticketing.service.ts`), usado por el botón
manual y por el cron. El ciclo de vida del vínculo alerta → ticket (cerrado, recuperado, limpieza) vive en
`unifi/unifi-ticket-lifecycle.service.ts` y corre al final de cada corrida del cron.

**Tech Stack:** NestJS 12 · TypeORM 1.x · PostgreSQL · Jest (`npm test -- <filtro>`) · Angular 22 + Material · Karma.

**Spec:** `docs/superpowers/specs/2026-12-23-network-grouped-tickets-design.md`

## Global Constraints

- TDD: test antes que la implementación en cada paso. Backend: `cd backend && npm test -- <filtro>` (nunca `npx jest`).
- Un archivo a la vez con confirmación del usuario entre archivos (CLAUDE.md), salvo que el usuario lo levante.
- Migración a mano; la entidad describe exactamente lo que crea; `cd backend && npm run migration:check` sale con exit 0.
- Código en inglés, commits y docs en español, commit con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Constantes (no configurables): ventana "se suma" **2 h** (`NETWORK_JOIN_WINDOW_MS = 2 * 60 * 60_000`); tolerancia de
  "en curso" de WAN **2 bloques de 5 min** (`WAN_ONGOING_TOLERANCE_MS = 10 * 60_000`); cron de Red
  **`*/10 9-17 * * 1-5`** con `timeZone: 'America/Argentina/Buenos_Aires'` (última corrida 17:50).
- Textos exactos: nota `Se suma: <título> — <site> · <dispositivo>`; `Recuperado HH:MM — <título>`;
  `Volvió a caer HH:MM — <título>`; `{señal}` del agrupado = `N alertas de red`; toast `Ticket creado · <Cliente> (N alertas)`
  / `Sumado al ticket #X`; marca `Ticket #X cerrado · sigue offline`; label de señal
  `Agrupar en un ticket si un cliente tiene más de 1 alerta`; línea de Admin
  `Tickets automáticos · Backups diario 07:30 · Red cada 10 min L–V 9–18 · Vencimientos diario 08:00`.
- Hora de notas en ART (`Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone })`,
  mismo helper que `prtg-lifecycle.service.ts:44` — extraer a `common/` si se repite).
- Nunca cerrar tickets desde InfraOps. Frontend: solo Angular Material, `ToastService`, reactividad local sin `load()`.

## Review Focus

1. **Odoo no responde en el chequeo de cerrados o en la nota:** la corrida sigue, no marca nada, no pierde filas; la
   nota fallida no impide guardar el vínculo (Task 4 y 5).
2. **Dos tickets abiertos del mismo cliente** (historia previa al cambio): "se suma" usa el más reciente dentro de la
   ventana, nunca uno fuera de ella (Task 3).
3. **Alerta con fila cerrada y "Abrir ticket" manual:** reemplaza la fila en lugar de dar 409 (Task 2).
4. **Corrida en vuelo:** si la anterior no terminó (UniFi lento), la nueva sale sin hacer nada (Task 6).
5. **Señal de agrupación apagada o con excepción para el cliente:** sin agrupar ni sumar, un ticket por alerta (Task 3).

---

### Task 1: Rachas de WAN — unir contiguas y marcar "en curso"

**Files:**
- Modify: `backend/src/integrations/unifi/unifi-wan-issues.ts`
- Test: `backend/src/integrations/unifi/unifi-wan-issues.spec.ts` (existente; si no existe, crear)

**Interfaces:**
- Produces: `WanIssue { type; startIndex: number; lastSeen: string; ongoing: boolean }`; constante exportada
  `WAN_ONGOING_TOLERANCE_MS`.

- [ ] **Step 1: Tests que fallan**
  - `merges contiguous streaks of the same type`: rachas `{index: 100, count: 1, wanDowntime: true}` y
    `{index: 101, count: 2, wanDowntime: true}` → un solo issue `startIndex: 100`, `lastSeen` = fin de 101+2.
  - `does not merge different types or gaps`: `wan_down` 100 + `wan_failover` 101 → 2; `wan_down` 100 + `wan_down` 102
    (count 1) → 2.
  - `ongoing when the streak ends within tolerance`: fin = now − 5 min → `ongoing: true`; fin = now − 11 min → `false`.
  - Entradas sin orden en el array se unen igual (ordenar por `index`).
- [ ] **Step 2:** `cd backend && npm test -- unifi-wan-issues` → FAIL.
- [ ] **Step 3:** Implementar: ordenar por `index`, unir si mismo tipo y `prev.index + prev.count >= cur.index`,
  `ongoing = nowMs - endMs <= WAN_ONGOING_TOLERANCE_MS`. El filtro de 24 h se aplica después de unir.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `fix(unifi): unir rachas de WAN contiguas y marcar caída en curso`.

### Task 2: Vínculo alerta → ticket con estado (entidad, migración, lectura)

**Files:**
- Modify: `backend/src/unifi/entities/unifi-ticket.entity.ts`, `backend/src/unifi/dto/unifi-alert-response.dto.ts`,
  `backend/src/unifi/unifi-alerts.service.ts`
- Create: `backend/src/migrations/1795200000000-UnifiTicketsLifecycle.ts`
- Test: `backend/src/unifi/unifi-alerts.service.spec.ts`

**Interfaces:**
- Produces:
  - `UnifiTicket` suma `closedAt: Date | null` (`closed_at timestamptz null`), `recoveredAt: Date | null`
    (`recovered_at timestamptz null`) y `label: string | null` (`label varchar null`: `<título> · <site> · <dispositivo>`
    del ítem al vincularlo; nombres de UniFi para la nota de recuperado, como `monitoring_tickets.label` de PRTG).
  - Los métodos que crean o vinculan filas reciben `alerts: NetworkTicketAlert[]` con
    `NetworkTicketAlert = { alertId: string; siteId: string; label: string }`.
  - `AlertWithTicketDto` suma `ongoing: boolean` (device/console: `true`; WAN: el de `WanIssue`) y
    `closedTicketId: number | null`; `odooTicketId` sale **solo** de filas con `closedAt === null`.
  - `UnifiAlertsService.createTicketForAlerts(alerts: NetworkTicketAlert[], clientId: string,
    helpdeskTeamId: number, tagIds: number[], title: string, description: string): Promise<{ odooTicketId: number }>`
    — un ticket, una fila por alerta. Reemplaza a `createTicket` (adaptar su único uso en `MonitoringService`).
    Conflict si alguna alerta tiene fila **abierta**; fila cerrada → se reemplaza (update).
  - `UnifiAlertsService.linkAlertsToTicket(alerts: NetworkTicketAlert[], clientId: string,
    odooTicketId: number): Promise<void>` — upsert por `alertId`, `closedAt/recoveredAt` en null.
  - `UnifiAlertsService.findOpenTicketsForClient(clientId: string): Promise<Array<{ odooTicketId: number; openedAt: Date }>>`
    — `openedAt` = menor `createdAt` de las filas abiertas de ese ticket; orden más reciente primero.

- [ ] **Step 1: Tests que fallan** (en `unifi-alerts.service.spec.ts`)
  - fila abierta → `odooTicketId` seteado, `closedTicketId: null`; fila cerrada → `odooTicketId: null`,
    `closedTicketId` = su número.
  - alerta de dispositivo → `ongoing: true`; WAN recuperada → `ongoing: false`.
  - `createTicketForAlerts` con 3 alertas → 1 llamada a `createDeviationTicket`, 3 filas con el mismo número.
  - `createTicketForAlerts` con alerta de fila cerrada → reemplaza, sin Conflict; con fila abierta → `ConflictException`.
  - `findOpenTicketsForClient` agrupa por ticket, `openedAt` = mínimo, ignora cerradas.
- [ ] **Step 2:** `npm test -- unifi-alerts` → FAIL.
- [ ] **Step 3:** Migración (`ALTER TABLE unifi_tickets ADD COLUMN closed_at timestamptz NULL, ADD COLUMN label varchar NULL, ADD COLUMN recovered_at
  timestamptz NULL`, down con `DROP COLUMN`), entidad, DTO, servicio.
- [ ] **Step 4:** `npm test -- unifi-alerts` → PASS; `npm run migration:run` en dev y `npm run migration:check` → exit 0.
- [ ] **Step 5:** Commit `feat(unifi): estado cerrado/recuperado del vínculo alerta → ticket`.

### Task 3: Reglas de agrupación (puras) + señal `network.multiple_alerts`

**Files:**
- Modify: `backend/src/monitoring/monitoring-signals.registry.ts`, `backend/src/monitoring/dto/monitoring-item.dto.ts`,
  `backend/src/monitoring/builders/network-items.builder.ts`
- Create: `backend/src/monitoring/network/network-ticketing.rules.ts`
- Test: `backend/src/monitoring/network/network-ticketing.rules.spec.ts`, `builders/network-items.builder.spec.ts`,
  `monitoring-signals.registry.spec.ts`

**Interfaces:**
- Consumes: `AlertWithTicketDto.ongoing / closedTicketId` (Task 2).
- Produces:
  - Registry: `{ key: 'network.multiple_alerts', source: 'NETWORK', label: 'Agrupar en un ticket si un cliente tiene más de 1 alerta', defaultSeverity: 'CRIT', valueType: 'boolean' }`; `NETWORK_GROUP_SIGNAL = 'network.multiple_alerts'`.
  - `NetworkItemDetail` suma `ongoing: boolean` y `closedTicketId: number | null` (el builder los copia; ítem `network.ok`:
    `ongoing: false, closedTicketId: null`). El builder ignora la señal de grupo (no es un tipo de alerta).
  - `type NetworkPlan = { kind: 'join'; odooTicketId: number; items: MonitoringItemDto[] } | { kind: 'group'; items: MonitoringItemDto[] } | { kind: 'single'; item: MonitoringItemDto }`
  - `planClientTickets(input: { toOpen: MonitoringItemDto[]; toJoinOnly: MonitoringItemDto[]; openTickets: Array<{ odooTicketId: number; openedAt: Date }>; groupingEnabled: boolean; now: Date }): NetworkPlan[]`
    — `toOpen`: pueden abrir ticket; `toJoinOnly`: solo se suman (WAN recuperadas en el automático).
  - `groupTicketDetail(items: MonitoringItemDto[]): string` (una línea `Site · dispositivo — mensaje` por ítem) y
    `joinNote(item): string` (`Se suma: …`).
  - `NETWORK_JOIN_WINDOW_MS`.

- [ ] **Step 1: Tests que fallan** (`network-ticketing.rules.spec.ts`)
  - ticket abierto hace 1 h → un `join` con `toOpen` + `toJoinOnly`.
  - ticket abierto hace 3 h → no join; 2 en `toOpen` → `group`; `toJoinOnly` se descarta.
  - dos tickets abiertos (30 min y 90 min) → join al de 30 min.
  - 1 en `toOpen`, sin ticket → `single`; 0 en `toOpen` y solo `toJoinOnly` sin ticket → `[]`.
  - `groupingEnabled: false` → un `single` por ítem de `toOpen`, nunca `join`.
  - builder: copia `ongoing` y `closedTicketId`; registry: la señal existe en `getCatalogSignals('NETWORK')`.
- [ ] **Step 2:** `npm test -- network-ticketing.rules network-items.builder monitoring-signals.registry` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `feat(monitoreo): reglas de agrupación de tickets de red por cliente`.

### Task 4: Ciclo de vida del vínculo (cerrados, recuperados, limpieza)

**Files:**
- Create: `backend/src/unifi/unifi-ticket-lifecycle.service.ts` (registrar y exportar en `unifi.module.ts`)
- Test: `backend/src/unifi/unifi-ticket-lifecycle.service.spec.ts`

**Interfaces:**
- Consumes: `UnifiTicket` (Task 2), `OdooService.getClosedTicketIds`, `OdooService.postSystemNote`.
- Produces: `UnifiTicketLifecycleService.sync(active: Array<{ alertId: string; ongoing: boolean; title: string }>, now: Date): Promise<void>`
  (`active` = alertas activas de esta corrida; `title` = título del ítem de Monitoreo).

- [ ] **Step 1: Tests que fallan**
  - fila abierta cuyo ticket Odoo da cerrado → `closedAt = now`; `getClosedTicketIds` rechaza → ninguna fila cambia y
    el resto del sync sigue.
  - fila abierta, alerta ausente o `ongoing: false`, sin `recoveredAt` → una nota por ticket con todas las líneas
    `Recuperado HH:MM — <label>` (hora ART, `label` de la fila) y `recoveredAt = now`.
  - fila abierta con `recoveredAt` y alerta de nuevo `ongoing: true` → nota `Volvió a caer HH:MM — <título>`,
    `recoveredAt = null`.
  - fila cerrada cuya alerta ya no está en `active` → borrada; cerrada y aún activa → se conserva, sin notas.
  - `postSystemNote` rechaza → se loguea, `recoveredAt` igual se marca (no reintenta en loop).
- [ ] **Step 2:** `npm test -- unifi-ticket-lifecycle` → FAIL.
- [ ] **Step 3:** Implementar (orden: cerrados → notas de abiertos → limpieza).
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `feat(unifi): notas de recuperado y seguimiento de cierre de tickets de red`.

### Task 5: Servicio de tickets de red (manual + automático)

**Files:**
- Create: `backend/src/monitoring/network/network-ticketing.service.ts` (provider en `monitoring.module.ts`)
- Modify: `backend/src/monitoring/monitoring.service.ts` (`createTicket`/`openTicketForItem` delegan NETWORK; quitar
  `createNetworkTicket`), `backend/src/monitoring/monitoring.controller.ts` (respuesta)
- Test: `backend/src/monitoring/network/network-ticketing.service.spec.ts`, ajustar `monitoring.service.spec.ts`

**Interfaces:**
- Consumes: Task 2 (`createTicketForAlerts`, `linkAlertsToTicket`, `findOpenTicketsForClient`), Task 3
  (`planClientTickets`, `groupTicketDetail`, `joinNote`), `MonitoringSettingsService.get('NETWORK')`, equipo de soporte
  como hoy, `buildTicketTexts` + `MONITORING_TICKET_DEFAULTS.NETWORK`, `TicketLogService.record`, `OdooService.postSystemNote`.
- Produces:
  - `type NetworkTicketResult = { odooTicketId: number; itemIds: string[]; joined: boolean }`
  - `NetworkTicketingService.openManual(item: MonitoringItemDto, clientItems: MonitoringItemDto[], rules: EffectiveMonitoringRules, userId: string): Promise<NetworkTicketResult>`
    — `clientItems`: ítems activos del cliente sin ticket abierto (incluye `item`). Si el plan no contiene `item`
    (agrupación apagada), abre solo `item`.
  - `NetworkTicketingService.runAuto(toOpen: MonitoringItemDto[], toJoinOnly: MonitoringItemDto[], rules: EffectiveMonitoringRules, now: Date): Promise<string[]>`
    — agrupa por `clientId`, ejecuta cada plan y devuelve los ids de ítems tiqueteados/sumados (para `markTicketed`).
    Error en un cliente → log y sigue con el siguiente.
  - `POST /monitoring/tickets` devuelve `{ odooTicketId, itemIds, joined }` para todas las fuentes (las demás:
    `itemIds: [itemId], joined: false`).
- Ticket agrupado: título/descripción con la regla de `network.multiple_alerts`, `{señal}` = `N alertas de red`,
  `{detalle}` = `groupTicketDetail`. Individual: como hoy (regla de su señal). Join: `postSystemNote` con las líneas
  `joinNote` (fallo de nota no impide `linkAlertsToTicket`), sin registro en ticket-log. Grupo/individual: un
  `TicketLogService.record` con `sourceRef` = id del primer ítem.

- [ ] **Step 1: Tests que fallan**
  - manual con 3 alertas del cliente sin ticket → 1 `createTicketForAlerts` con 3, título con `3 alertas de red`,
    resultado `itemIds` de los 3, `joined: false`.
  - manual con ticket abierto hace 30 min → `linkAlertsToTicket` + nota `Se suma: …`, `joined: true`.
  - manual con agrupación apagada (`rules.resolve('network.multiple_alerts', clientId).enabled === false`) → solo el ítem.
  - `runAuto` con 2 clientes → un ticket por cliente; falla Odoo en el primero → el segundo igual se abre.
  - `MonitoringService.createTicket` de un ítem NETWORK pasa los ítems activos del cliente sin ticket abierto.
- [ ] **Step 2:** `npm test -- network-ticketing.service monitoring.service monitoring.controller` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `feat(monitoreo): un ticket por cliente para alertas de red`.

### Task 6: Cron de Red cada 10 min en horario laboral + horarios en Admin (backend)

**Files:**
- Create: `backend/src/monitoring/monitoring-schedules.ts`
- Modify: `backend/src/monitoring/monitoring-auto-tickets.cron.ts`, `backend/src/monitoring/monitoring-settings.controller.ts`,
  `backend/src/monitoring/monitoring-settings.service.ts`
- Test: `monitoring-auto-tickets.cron.spec.ts`, `monitoring-settings.controller.spec.ts`, `monitoring-settings.service.spec.ts`

**Interfaces:**
- Consumes: Task 4 `sync`, Task 5 `runAuto`, `MonitoringFirstSeenService.sync/markTicketed`.
- Produces:
  - `MONITORING_AUTO_TICKET_SCHEDULES: Record<'BACKUP' | 'NETWORK' | 'EXPIRATION', { cron: string; label: string }>` =
    BACKUP `{ cron: '30 7 * * *', label: 'diario 07:30' }` · NETWORK `{ cron: '*/10 9-17 * * 1-5', label: 'cada 10 min L–V 9–18' }` ·
    EXPIRATION `{ cron: '0 8 * * *', label: 'diario 08:00' }`; los tres `@Cron` usan `.cron` y
    `{ timeZone: 'America/Argentina/Buenos_Aires' }`.
  - `GET /monitoring/settings/schedules` (declarado **antes** de `:source`, ADMIN) →
    `Array<{ source: 'BACKUP' | 'NETWORK' | 'EXPIRATION'; label: string; lastSyncedAt: string | null }>`.
- `runNetwork`: guard `networkRunning` (corrida en vuelo → sale). Flujo: `readActiveItems('NETWORK')` → `firstSeen.sync`
  como hoy → `toOpen` = elegibles de hoy **y** `detail.ongoing` **y** `fs.firstSeenAt < now` (inicio de corrida);
  `toJoinOnly` = activos sin ticket con `detail.ongoing === false` → `runAuto` → `markTicketed` de los ids devueltos →
  `lifecycle.sync(itemsActivos, now)`. Backups y Vencimientos siguen con el loop genérico.

- [ ] **Step 1: Tests que fallan**
  - alerta en curso vista por primera vez en esta corrida → no se tiquetea; en la siguiente sí.
  - alerta WAN recuperada → va a `toJoinOnly`, nunca a `toOpen`.
  - corrida en vuelo → la segunda llamada no lee la fuente.
  - `lifecycle.sync` se llama con los activos aunque `runAuto` falle.
  - `GET schedules` devuelve las 3 fuentes con `lastSyncedAt` de `monitoring_source_settings` (null si no hay fila).
- [ ] **Step 2:** `npm test -- monitoring-auto-tickets monitoring-settings` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Mismo comando → PASS; luego `npm test` completo → PASS.
- [ ] **Step 5:** Commit `feat(monitoreo): tickets de red cada 10 min en horario laboral`.

### Task 7: Frontend — drawer y store de Monitoreo

**Files:**
- Modify: `frontend/src/app/core/models/monitoring.models.ts`, `core/services/monitoring.service.ts`,
  `core/services/monitoring-store.service.ts`, `features/monitoring/components/monitoring-drawer/monitoring-drawer.component.{ts,html}`
- Test: specs de los mismos (`monitoring-store.service.spec.ts`, `monitoring-drawer.component.spec.ts`)

**Interfaces:**
- Consumes: respuesta de Task 5, `NetworkItemDetail.ongoing/closedTicketId` (Task 3).
- Produces: `MonitoringService.createTicket(itemId): Observable<{ odooTicketId: number; itemIds: string[]; joined: boolean }>`;
  `MonitoringStore.setTicket(itemIds: string[], odooTicketId: number)` (array; adaptar usos).

- [ ] **Step 1: Tests que fallan**
  - store: `setTicket(['a','b'], 7)` → ambos ítems con `odooTicketId: 7`, sin request.
  - drawer: respuesta con 3 `itemIds` → `toast.ok('Ticket creado · Cliente (3 alertas)', link)`; 1 ítem → texto actual;
    `joined: true` → `toast.ok('Sumado al ticket #X', link)` (número con `formatOdooTicketId`).
  - drawer NETWORK con `closedTicketId: 123` → muestra `Ticket #123 cerrado · sigue offline` con link a Odoo;
    `ongoing: false` → fila `Estado` = `Recuperada`.
- [ ] **Step 2:** `cd frontend && npm test -- --include='**/monitoring-*'` → FAIL.
- [ ] **Step 3:** Implementar (marca con `.dlg-callout--warn` o el estilo del aviso PRTG equivalente; sin estilos nuevos).
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `feat(monitoreo): drawer de red con tickets agrupados y ticket cerrado`.

### Task 8: Frontend — horarios en Admin → Monitoreo

**Files:**
- Modify: `frontend/src/app/features/admin/monitoring-config/monitoring-config.component.{ts,html,scss}`,
  servicio de config de monitoreo del front (el que ya llama a `/monitoring/settings`)
- Test: `monitoring-config.component.spec.ts`

**Interfaces:**
- Consumes: `GET /monitoring/settings/schedules` (Task 6).

- [ ] **Step 1: Test que falla:** con la respuesta mock se renderiza
  `Tickets automáticos · Backups diario 07:30 · Red cada 10 min L–V 9–18 · Vencimientos diario 08:00` y la última corrida
  de cada fuente (`HH:mm` o `—`); error del endpoint → la línea no aparece (no rompe las tabs).
- [ ] **Step 2:** `cd frontend && npm test -- --include='**/monitoring-config*'` → FAIL.
- [ ] **Step 3:** Implementar en la banda debajo del `page-header` (fuera de las tabs), tipografía de `page-sub`.
- [ ] **Step 4:** Mismo comando → PASS; `npm test` completo → PASS.
- [ ] **Step 5:** Commit `feat(admin-monitoreo): horarios de tickets automáticos`.

### Task 9: Documentación

**Files:**
- Modify: `CLAUDE.md` (bloque `/monitoreo`: Red cada 10 min L–V 9–18, agrupación por cliente, ventana 2 h, `unifi_tickets`
  con `closed_at`/`recovered_at`, línea de horarios), `frontend/src/assets/docs/30-monitoreo.md`,
  `frontend/src/assets/docs/52-admin-monitoreo.md`

- [ ] **Step 1:** Redactar (proponer al usuario antes de escribir, regla del CLAUDE.md).
- [ ] **Step 2:** Commit `docs(monitoreo): tickets de red agrupados`.
- [ ] **Step 3:** Proponer el update a la cadena "Automatización de operaciones técnicas — seguimiento"
  (Proceso / Antes vs Ahora / Herramienta / Métrica: sin número inventado / Estado).
