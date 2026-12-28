# Clientes: lista corregida + drawer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que la lista de Clientes muestre el estado real de las horas cualquier día del mes y que un click abra un drawer con tickets de Odoo, alertas y mantenimientos.

**Architecture:** La regla de horas es una función pura en `client.models.ts`. Un endpoint nuevo lee los tickets del cliente en vivo desde Odoo. El drawer es un componente del módulo Clientes sobre `app-drawer-shell`: pide solo los tickets; tareas y alertas las recibe de la lista, que ya las cargó para la columna Atención.

**Tech Stack:** NestJS 12 + Jest · Angular 22 + Material + Karma/Jasmine · Odoo XML-RPC (`OdooSystemRpcService`)

**Spec:** `docs/superpowers/specs/2026-12-27-clients-drawer-design.md` · **Mockup:** `docs/mockups/clientes-v1.html` (versión B)

## Global Constraints

- Branch `feature/clients-drawer` desde `develop`. Primer commit: mockup, spec y plan. Sin merge ni push hasta la prueba manual de Leandro.
- TDD. Código en inglés, textos y commits en español. Sin standalone components, sin `any`, sin controles HTML nativos, sin `::ng-deep`.
- `mat-form-field` con `appearance="outline"`, sin fijar altura.
- **No cambiar el formato de las horas:** Contratadas / Usadas / Disponibles + barra + %, en fila y bloque global. Solo colores.
- `hoursBarState` y el dashboard no se tocan.
- Sin migraciones. Nada de Odoo ni de InfraDoc se guarda.
- Backend: `cd backend && npm test -- <filtro>`. Frontend: `cd frontend && npm test -- --watch=false --browsers=ChromeHeadless --include='<glob>'`.
- Textos exactos: `Sin actividad` · `Uso bajo` · `Normal` · `Excedente` · `Odoo no responde` · `Sin abono de horas` · `Sin datos de horas` · `Al día` · `Cliente sin vincular a Odoo`.

## Review Focus

1. Cambiar rápido de cliente con ↓ y que llegue tarde la respuesta del anterior → se ven solo los tickets del seleccionado (Task 4).
2. Falla la lectura de tareas o de Monitoreo → la columna Atención no dice "Al día" (Task 2).
3. El cliente abierto deja de cumplir el filtro o la búsqueda → el drawer se cierra (Task 5).
4. ↑ ↓ Esc mientras se escribe en el buscador o hay un select abierto → no cambian ni cierran el drawer (Task 5).
5. Ticket sin técnico o sin SLA (Odoo devuelve `false`) → "Sin asignar" y no figura vencido (Tasks 3 y 4).

---

### Task 1: Regla de horas y arreglos de la lista

**Files** (en `frontend/src/app/`):
- Modify: `core/models/client.models.ts`, `features/clients/clients-list/clients-list.component.{ts,html,scss}`
- Test: `core/models/client.models.spec.ts` (nuevo), `clients-list.component.spec.ts`

**Interfaces — Produces:**

```typescript
export type HoursZone = 'crit' | 'low' | 'ok' | 'warn'; // se muda desde clients-list.component.ts
export function hoursZone(
  hours: Pick<ClientSubscriptionHours, 'contracted' | 'delivered'>,
  period: { year: number; month: number },
  today: Date,
): HoursZone;
```

- [ ] **Step 1: Tests de `hoursZone`** (mes 12/2026, 31 días, 31 h contratadas → 1 h esperada por día)

```typescript
const DEC = { year: 2026, month: 12 };
const zone = (delivered: number, day: number, period = DEC) =>
  hoursZone({ contracted: 31, delivered }, period, new Date(2026, 11, day));

it('0 h hasta el día 10 es normal', () => expect(zone(0, 10)).toBe('ok'));
it('0 h desde el día 11 es sin actividad', () => expect(zone(0, 11)).toBe('crit'));
it('menos del 60 % de lo esperado es uso bajo', () => expect(zone(5.9, 10)).toBe('low'));
it('60 % exacto de lo esperado es normal', () => expect(zone(6, 10)).toBe('ok'));
it('todo lo contratado es normal', () => expect(zone(31, 5)).toBe('ok'));
it('más de lo contratado es excedente', () => expect(zone(31.5, 5)).toBe('warn'));
it('mes cerrado: se espera el 100 %', () => {
  const nov = { year: 2026, month: 11 };
  expect(zone(0, 5, nov)).toBe('crit');
  expect(zone(18, 5, nov)).toBe('low');
  expect(zone(19, 5, nov)).toBe('ok');
});
```

- [ ] **Step 2:** `--include='**/client.models.spec.ts'` → FAIL (`hoursZone` no existe)
- [ ] **Step 3:** Implementar. Comparar `delivered * diasDelMes < 0.6 * contracted * dia` con tolerancia de `1e-9` (el caso 60 % exacto).
- [ ] **Step 4:** Correr → PASS
- [ ] **Step 5: Tests del componente.** `jasmine.clock().mockDate(new Date(2026, 11, 15))` en el `beforeEach`. Reemplazar los de `getHoursState`, `getHoursBarState` y `nameFilter`, y los que esperan que `navigateMonth` borre filtros:
  - badge, `metric__value`, `bar-fill` y `bar-pct` de una fila comparten el sufijo de zona (`--low` con 2 de 20 h).
  - la fila sigue mostrando los tres rótulos `Contratadas`, `Usadas`, `Disponibles`.
  - error en `getSubscriptionHours` → fila `Odoo no responde`, los cuatro KPIs de zona `—`, y el bloque global sin números.
  - `contracted: 0` en el mes actual → `Sin abono de horas`; en un mes cerrado → `Sin datos de horas`.
  - `nameQuery = 'clinica'` encuentra `Clínica Los Robles`.
  - `navigateMonth(-1)` conserva `nameQuery`, `serviceFilter` y `selectedZone`.
  - después de un error, navegar a un mes que responde bien limpia el error.
- [ ] **Step 6:** Correr `--include='**/clients-list.component.spec.ts'` → FAIL
- [ ] **Step 7: Implementar en el componente**
  - `hoursError: boolean`, `nameQuery: string` (reemplaza `nameFilter` y su menú; `matInput` en la barra del mes, `matchesSearch`).
  - `getHoursState(h): HoursZone` delega en `hoursZone`. Se borran `getHoursBarState` y el uso de `hoursBarState`; `globalHoursBarState` pasa a `globalHoursZone`.
  - SCSS: modificador `--low` con `var(--accent)` en `metric__value`, `bar-fill`, `bar-pct`, `kpi-hours__pct`, `kpi-hours__fill`, `kpi-hours__metric-val`.
  - Pies de KPI: `0 h pasados 10 días` · `menos de lo esperado` · `acorde al día` · `más de lo contratado`.
  - `@for` de filas con `track row.id`.
- [ ] **Step 8:** Correr → PASS
- [ ] **Step 9:** Commit `feat(clients): estado de horas según el día del mes y errores de Odoo visibles`

---

### Task 2: Columna Atención

**Files** (en `frontend/src/app/features/clients/clients-list/`):
- Create: `client-attention.util.ts`, `client-attention.util.spec.ts`
- Modify: `clients-list.component.{ts,html,scss,spec.ts}`

**Interfaces — Consumes:** `TasksService.getAll({ year, month })`, `MonitoringStore.state$` / `open()`, `filterItems` de `features/monitoring/monitoring-view.utils`.

**Produces:**

```typescript
export interface ClientAttention { crit: number; pending: number; complete: boolean }
/** tasks null = cargando o falló. monitoringReady false = alguna fuente cargando o con error. */
export function buildAttention(
  clientId: string, tasks: Task[] | null, items: MonitoringItem[], monitoringReady: boolean,
): ClientAttention;
export function cycleTasks(tasks: Task[]): Task[]; // sin EXPIRATION_CONTROL
```

En `ClientsListComponent`: `tasksByClient: Map<string, Task[]>`, `tasksError: boolean`, `monitoringItems: MonitoringItem[]`.

- [ ] **Step 1: Tests del util**
  - cuenta `PENDING` e `IN_PROGRESS`; no cuenta `DONE`, `NOT_DONE`, `ESCALATED` ni `EXPIRATION_CONTROL`.
  - `crit` cuenta solo `severity: 'CRIT'` del cliente; un WARN, un UPCOMING y un CRIT de otro cliente no suman.
  - `tasks: null` → `complete: false`. `monitoringReady: false` → `complete: false`.
- [ ] **Step 2:** Correr → FAIL · **Step 3:** Implementar · **Step 4:** Correr → PASS
- [ ] **Step 5: Tests del componente** (mocks de `TasksService` y `MonitoringStore` con `state$` como `BehaviorSubject`)
  - 1 crítico y 2 pendientes → chips `1 crít.` y `2 pend.`.
  - sin nada y `complete` → `Al día`.
  - `getAll` de tareas falla → no aparece `Al día` y muestra `—`; los críticos se siguen viendo.
  - cambiar de mes vuelve a pedir tareas con el mes nuevo; `store.open()` se llama una sola vez.
- [ ] **Step 6:** Correr → FAIL
- [ ] **Step 7: Implementar.** Tareas con `switchMap` sobre el mismo `load$` de las horas y `catchError` interno, para que un error no corte el stream. `monitoringReady` = ninguna fuente en `loading` ni en `sourceErrors`, y `prtgFailingSince` nulo. Precalcular la atención en un `Map` cuando cambian tareas o estado, no en cada detección de cambios.
- [ ] **Step 8:** Correr → PASS · **Step 9:** Commit `feat(clients): columna Atención con críticos y tareas pendientes`

---

### Task 3: Endpoint de tickets del cliente

**Files** (en `backend/src/integrations/odoo/`):
- Create: `client-tickets.service.ts`, `client-tickets.controller.ts`, `dto/client-tickets.dto.ts` y los dos `.spec.ts`
- Modify: `odoo-integration.module.ts`, `docs/odoo/api.md` (`commercial_partner_id` y `total_hours_spent`)

**Interfaces — Produces:** `GET /clients/:clientId/odoo-tickets`

```typescript
export interface ClientTicketDto {
  id: number; name: string; assignee: string | null; stage: string;
  /** null para Soporte; nombre del equipo para el resto. */
  team: string | null;
  createdAt: string;        // ISO
  closedAt: string | null;  // ISO
  slaOverdue: boolean;      // siempre false en cerrados
  hoursSpent: number;
}
export interface ClientTicketsDto {
  linked: boolean;          // false = cliente sin odooPartnerId
  open: ClientTicketDto[]; closed: ClientTicketDto[]; closedTotal: number;
}
// ClientTicketsService
getClientTickets(clientId: string, now?: Date): Promise<ClientTicketsDto>;
```

- [ ] **Step 1: Tests del service** (mock de `callKw` por método; `now = new Date('2026-12-27T15:00:00Z')`, partner 50, `supportHelpdeskTeamId: 2`)
  - dominio de abiertos: `[['commercial_partner_id','=',50],['stage_id.fold','=',false]]`.
  - dominio de cerrados: `[['commercial_partner_id','=',50],['stage_id.fold','=',true],['close_date','>=','2026-11-27 15:00:00']]`, `limit: 100`, `order: 'close_date desc'`, y `search_count` con el mismo dominio → `closedTotal`.
  - ticket del equipo `[4, 'Laboratorio']` → `team: 'Laboratorio'`; del equipo 2 → `team: null`.
  - `user_id: false` → `assignee: null`; `sla_deadline: false` → `slaOverdue: false`; `sla_deadline: '2026-12-27 14:59:00'` → `true`.
  - abiertos ordenados: vencidos primero, después el más viejo.
  - `create_date: '2026-12-20 10:00:00'` → `'2026-12-20T10:00:00.000Z'`.
  - sin `odooPartnerId` → `{ linked: false, open: [], closed: [], closedTotal: 0 }` y `callKw` no se llama.
  - cliente inexistente → `NotFoundException`. Error de Odoo → se propaga (503), no devuelve listas vacías.
- [ ] **Step 2:** `npm test -- client-tickets` → FAIL
- [ ] **Step 3: Implementar.** Tres llamadas en paralelo; campos `id, name, user_id, stage_id, team_id, create_date, close_date, sla_deadline, total_hours_spent`.
- [ ] **Step 4: Controller.** `@Controller('clients/:clientId/odoo-tickets')`, `JwtAuthGuard`, `ParseUUIDPipe`, sin `@DisplayAllowed()`. Test: delega en el service con el id.
- [ ] **Step 5:** `npm test -- client-tickets` → PASS; `npm run build` sin errores
- [ ] **Step 6: Contraste con Odoo de prueba.** `npm run odoo:explore -- count helpdesk.ticket '<dominio de abiertos>'` para un cliente con tickets en Laboratorio: mismo total que el endpoint.
- [ ] **Step 7:** Commit `feat(odoo): tickets abiertos y cerrados por cliente`

---

### Task 4: Componente del drawer

**Files** (en `frontend/src/app/`):
- Create: `features/clients/client-drawer/client-drawer.component.{ts,html,scss,spec.ts}`
- Modify: `core/models/client.models.ts` (`ClientTicket` y `ClientTickets`, mismos campos que los DTO de Task 3), `core/services/clients.service.ts`, `features/clients/clients.module.ts`

**Interfaces — Consumes:** endpoint de Task 3; `cycleTasks` de Task 2; `app-drawer-shell`, `app-card-shell`, `OdooUrlService.ticketUrl`, `formatOdooTicketId`, `formatAge`, `compareItems`, `filterItems`, `typeLabelLong`, `typeColor`, `statusLabel`, `statusBadge`.

**Produces:**

```typescript
// ClientsService
getOdooTickets(clientId: string): Observable<ClientTickets>;
// app-client-drawer
@Input({ required: true }) client: ClientWithHoursAndServices;
@Input() zone: HoursZone | null;               // null = sin badge
@Input() tasks: Task[] | null;                 // null = cargando
@Input() tasksError: boolean;
@Input() alerts: MonitoringItem[];             // ya filtradas por cliente
@Input() alertsReady: boolean;
@Input() period: { year: number; month: number };
@Output() drawerClosed: EventEmitter<void>;
```

- [ ] **Step 1: Tests**
  - secciones en orden: `Tickets abiertos`, `Cerrados, últimos 30 días`, `Alertas activas`, `Mantenimientos de diciembre`.
  - abierto vencido → badge `SLA vencido`; si no, la etapa. `assignee: null` → `Sin asignar`. `team: 'Laboratorio'` → chip `Laboratorio`.
  - 6 cerrados → se ven 4 y `Ver los 6`; al hacer click, los 6. `closedTotal: 130` con 100 recibidos → aviso `Se muestran 100 de 130.`
  - cambiar `client` con la respuesta anterior pendiente (`Subject`): al llegar la vieja, no se muestra; también vuelve a 4 cerrados.
  - error → `Odoo no responde, no se pudieron leer los tickets.` + botón `Reintentar`, que vuelve a pedir; alertas y mantenimientos siguen visibles.
  - `linked: false` → `Cliente sin vincular a Odoo`, sin `Sin tickets abiertos`.
  - `alertsReady: false` y sin alertas → `Leyendo Monitoreo…`, no `Sin alertas en Monitoreo`.
  - `tasksError` → `No se pudieron cargar los mantenimientos.`; con tareas, el título muestra hechos/total (`4/5`, hechos = `DONE`).
  - cada ticket es un link a Odoo con `target="_blank" rel="noopener"`.
- [ ] **Step 2:** Correr → FAIL
- [ ] **Step 3: Implementar.** Pedido de tickets con `switchMap` disparado en `ngOnChanges` solo si cambió `client.id`. Links internos: alerta → `/monitoreo?client=<id>`; tarea → `/tasks?client=<id>&year=<y>&month=<m>`. Estilos: `.sec-label` global, tintes sobre `var(--card)`, ancho 500px.
- [ ] **Step 4:** Correr → PASS · **Step 5:** Commit `feat(clients): drawer con tickets, alertas y mantenimientos`

---

### Task 5: Integrar el drawer en la lista y borrar las páginas viejas

**Files** (en `frontend/src/app/`):
- Modify: `features/clients/clients-list/clients-list.component.{ts,html,scss,spec.ts}`, `clients-routing.module.ts`, `clients.module.ts`, `core/shell/shell.component.{ts,html,scss,spec.ts}`
- Delete: `features/clients/client-detail/`, `client-overview/`, `client-mantenimientos/`, `core/services/sidenav-context.service{,.spec}.ts`

**Interfaces — Consumes:** `app-client-drawer` (Task 4). **Produces:** `selectedId: string | null` en la lista.

- [ ] **Step 1: Tests de la lista**
  - click abre; click en la misma fila cierra; `drawerClosed` y Esc cierran.
  - ↓ y ↑ recorren `filteredClients` en el orden visible; en los extremos no cambia.
  - Esc y flechas con el foco en `input`, `textarea`, `[role="combobox"]` o `[role="listbox"]` → no hacen nada.
  - escribir una búsqueda o elegir una zona que excluye al cliente abierto → `selectedId` queda en `null`.
  - cambiar de mes mantiene el drawer abierto y le pasa el período nuevo.
  - con el drawer abierto no se renderizan Servicios ni Atención.
- [ ] **Step 2:** Correr → FAIL
- [ ] **Step 3: Implementar.** `HostListener('document:keydown')`, mismo criterio de exclusión que `ShellComponent.onKeydown`; `preventDefault` y `scrollIntoView({ block: 'nearest' })` al mover. Fila con `role="button"`, `tabindex="0"` y Enter. Columnas con drawer: `minmax(120px,1fr) 270px 105px`.
- [ ] **Step 4: Rutas.** `{ path: '', component: ClientsListComponent }, { path: '**', redirectTo: '' }`. Borrar los archivos de la lista, el modo cliente del shell (`clientContext`, `sidenav--wide`, estilos `client-nav-*`) y sus specs. Sacar de `clients.module.ts` los módulos Material que queden sin uso.
- [ ] **Step 5:** `grep -rn "SidenavContext\|clientContext\|client-nav" src/app` → sin resultados
- [ ] **Step 6:** `--include='**/clients/**/*.spec.ts'` y `--include='**/shell/*.spec.ts'` → PASS; `npm run build` sin errores
- [ ] **Step 7:** Commit `feat(clients): el click abre el drawer y se retiran overview y mantenimientos`

---

### Task 6: Llegar filtrado a Mis tareas y Monitoreo

**Files** (en `frontend/src/app/features/`):
- Modify: `tasks/tasks-unified.component.{ts,spec.ts}`, `monitoring/monitoring.component.{ts,spec.ts}`, `monitoring/monitoring-view.utils.{ts,spec.ts}`

**Interfaces — Produces:** query params `/tasks?client&year&month` y `/monitoreo?client`; `MonitoringFilters.clientId: string | null`.

- [ ] **Step 1: Tests de tareas**
  - `?client=c1&year=2026&month=11` → `getAll` recibe exactamente `{ clientId: 'c1', year: 2026, month: 11 }`, aunque haya otros filtros guardados.
  - al entrar así, `localStorage[TASKS_FILTERS_KEY]` no cambia.
  - `month=13` o no numérico → se usa el mes actual.
  - sin `client`, se restauran los filtros guardados como hoy.
- [ ] **Step 2: Tests de Monitoreo**
  - `filterItems` con `clientId: 'c1'` deja solo ese cliente; con `null`, todos.
  - `?client=c1` lo aplica; `hasExtraFilters` da `true`; `resetFilters` lo limpia.
  - `?source=EXPIRATION` sigue funcionando igual.
- [ ] **Step 3:** Correr ambos → FAIL
- [ ] **Step 4: Implementar.** En tareas, los params se leen una vez en `ngOnInit` y reemplazan a `restoreFilters()`; los filtros se guardan recién cuando el usuario cambia algo.
- [ ] **Step 5:** `--include='**/tasks/*.spec.ts'` y `--include='**/monitoring/**/*.spec.ts'` → PASS
- [ ] **Step 6:** Commit `feat(clients): los links del drawer abren Mis tareas y Monitoreo filtrados`

---

### Task 7: Manual, CLAUDE.md y verificación final

**Files:**
- Modify: `frontend/src/assets/docs/32-clientes.md`, `CLAUDE.md` (línea de `/clients` en "Vistas definidas")

- [ ] **Step 1:** Reescribir `32-clientes.md`: estados de horas con la tabla del spec, qué significa cada texto (`Odoo no responde`, `Sin abono de horas`, `Sin datos de horas`), columna Atención y secciones del drawer. Aclarar que incluye los tickets de todos los equipos.
- [ ] **Step 2:** `CLAUDE.md`: `/clients` = lista + drawer; endpoint de tickets por `commercial_partner_id`, todos los equipos; regla de horas en `hoursZone`.
- [ ] **Step 3:** Suites completas: `cd backend && npm test`, `cd frontend && npm test -- --watch=false --browsers=ChromeHeadless`; `npm run build` en ambos → todo verde.
- [ ] **Step 4:** Commit `docs(clients): manual y contexto del drawer de clientes`
- [ ] **Step 5: Prueba manual (Leandro)**
  - Un cliente con equipos en reparación: el ticket de Laboratorio aparece con su chip.
  - Los tickets abiertos coinciden con los que lista Odoo para ese cliente.
  - Repetir el endpoint contra el Odoo 20 de prueba.
  - Un mes cerrado, y Odoo mal configurado en local para ver los avisos.
