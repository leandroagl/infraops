# Equipo: ficha mensual del técnico (etapa 1) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pantalla `/equipo` con la ficha mensual por técnico, y captura en el drawer de lo que faltaba al empezar, lo que quedó y por qué.

**Architecture:** Tres columnas nuevas en `tasks` guardan inicio y motivos. El drawer avisa al backend cuando carga la ficha y la relee al completar. El módulo `team` arma la ficha con una función pura sobre las mismas tareas que devuelve `TasksService.findAll`; el front solo la pinta.

**Tech Stack:** NestJS 12, TypeORM 1.x, PostgreSQL, Angular 22 (NgModules), Angular Material, Jest, Karma + Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-29-equipo-ficha-tecnico-design.md` · **Mockup:** `docs/mockups/ficha-tecnico-v1.html`

## Global Constraints

- TDD; código en inglés, commits en español; solo Angular Material, `appearance="outline"`; avisos por `ToastService`; `standalone: false`.
- Roles de Equipo: ADMIN, TL y COORDINATOR. TECHNICIAN y DISPLAY reciben 403.
- Sin nota, sin porcentajes, sin comparar técnicos. Sin SLA, horas ni escaladas (etapa 2).
- La ficha arranca en **enero de 2027**; meses anteriores no se pueden elegir.
- Tipos con ficha: `SERVER_HOST_MAINTENANCE`, `ROUTER_MAINTENANCE`, `QNAP_MAINTENANCE`, `UPS_CONTROL`, `VEEAM_BACKUP`.
- Regla 3: no se guardan valores de InfraDoc; solo conteos y texto del técnico.
- Textos exactos: `Revisando InfraDoc…`, `Quedan N datos sin documentar en InfraDoc` (`Queda 1 dato…`), `¿Por qué quedó pendiente? (opcional)`, `Volver y completar`, `Cerrar igual`, `Sin motivo cargado`.
- **No mergear a `develop` hasta que salga el deploy de fin de mes**: este branch va en un deploy propio, antes de generar enero.
- Tests: `cd backend && npm test -- <filtro>`; `cd frontend && npm test -- --watch=false --include="**/<archivo>.spec.ts"`.
- `TD/` = `frontend/src/app/features/technician/task-drawer/`.

## Review Focus

1. Se cambia de tarea o se cierra el drawer durante "Revisando InfraDoc…": el popup no debe abrirse sobre otra tarea (Task 5).
2. InfraDoc o Veeam no responden al releer: se cierra igual con la primera lectura, sin quedar trabado más de 20 s (Tasks 4 y 5).
3. La relectura no borra controles ya cargados: UPS y routers reconstruyen su formulario si cambian los datos (Task 4).
4. Los faltantes de VMs aparecen recién al correr el control ESXi, después de abrir: tienen que contar como "había" (Task 2).
5. Una tarea del mes pasa de un técnico a otro o queda sin técnico: aparece una sola vez, o ninguna, sin romper la ficha (Task 6).

---

### Task 1: Columnas, motivos y bloqueo de reasignación

**Files:**
- Create: `backend/src/migrations/1795500000000-TaskDocReview.ts`
- Modify: `backend/src/tasks/task.entity.ts`, `backend/src/tasks/tasks.service.ts` (`update`, `updateStatus`), `backend/src/tasks/tasks.controller.ts`, `backend/src/tasks/dto/update-task-status.dto.ts`
- Test: `tasks.service.spec.ts`, `tasks.controller.spec.ts`

**Interfaces (Produces):**
- `Task.docGapStart: number | null` (`doc_gap_start int`), `Task.docGapReason: string | null` (`doc_gap_reason text`, `select: false`), `Task.notDoneReason: string | null` (`not_done_reason text`, `select: false`).
- `UpdateTaskStatusDto.docGapReason?: string` (`@IsOptional @IsString @MaxLength(500)`).
- `updateStatus(id, status, options: { timeSpentMinutes?; reason?; docGapReason?; userId? })`.

- [ ] **Step 1: Tests que fallan** en `tasks.service.spec.ts`:
  - `DONE con docGapCount 3 y docGapReason "  Sin factura "` → el `update` incluye `docGapReason: 'Sin factura'`.
  - `DONE con motivo de solo espacios` → `docGapReason: null`.
  - `DONE con docGapCount 0 y motivo` → `docGapReason: null`.
  - `NOT_DONE con reason` → `notDoneReason` = ese texto; `NOT_DONE sin reason` → `'Cierre automático de fin de mes'`.
  - `update con otro técnico en DONE, ESCALATED y NOT_DONE` → `BadRequestException('No se puede reasignar una tarea cerrada')`, sin llamar a Odoo.
  - `update de fecha en una tarea cerrada` sigue funcionando.
  - En el controller: `docGapReason` del DTO llega a `updateStatus`.
- [ ] **Step 2:** `npm test -- tasks` → FAIL.
- [ ] **Step 3: Implementar.** Migración con las tres columnas nullable y `down` que las borra. En `updateStatus`, sumar los motivos al mismo `updates` que ya se guarda.
- [ ] **Step 4:** `npm test -- tasks` → PASS. `npm run migration:run && npm run migration:revert && npm run migration:run && npm run migration:check` → `No changes in database schema were found`.
- [ ] **Step 5: Commit** `feat(tasks): guarda motivos de cierre y bloquea reasignar tareas cerradas`

### Task 2: Lo que faltaba al empezar (backend)

**Files:**
- Create: `backend/src/maintenance-logs/dto/doc-start.dto.ts`, `backend/src/maintenance-logs/doc-start.controller.ts`
- Modify: `maintenance-logs.service.ts`, `maintenance-logs.module.ts`
- Test: `maintenance-logs.service.spec.ts`, `doc-start.controller.spec.ts`

**Interfaces:**
- Consumes: `Task.docGapStart`, `docGapCountOf(payload): number | null`.
- Produces: `PUT /tasks/:taskId/doc-start`, body `{ type: TaskType; docCheck: object | array }` → `{ docGapStart: number | null }`. Roles ADMIN, TL, TECHNICIAN. `MaintenanceLogsService.recordDocStart(taskId, dto)`.

**Regla:** `doc_gap_start` guarda el **máximo de faltantes visto mientras la tarea está abierta**. La primera apertura lo fija; solo puede subir. Así cuentan los faltantes que aparecen después, como VMs detectadas en ESXi.

- [ ] **Step 1: Tests que fallan:**
  - primera vez con 5 faltantes → 5; después con 2 → queda 5; después con 7 → 7.
  - primera vez con 0 → 0 (dato conocido, distinto de null).
  - tarea DONE → no escribe, devuelve el valor actual.
  - `dto.type` distinto de `task.type` → `BadRequestException`; tarea inexistente → `NotFoundException`.
  - `docCheck` que `docGapCountOf` no reconoce → no escribe.
  - `create`/`update` de log con 4 faltantes en tarea abierta e inicio 2 → sube a 4; con 0 faltantes e inicio null → **queda null**; en tarea cerrada → no toca el inicio.
- [ ] **Step 2:** `npm test -- maintenance-logs` → FAIL.
- [ ] **Step 3: Implementar.** Un único UPDATE atómico, compartido por el endpoint y `syncDocGapCount`:

```sql
UPDATE tasks SET doc_gap_start = GREATEST(COALESCE(doc_gap_start, 0), $count)
WHERE id = $id AND status IN ('PENDING', 'IN_PROGRESS')
```

  Desde un guardado de log solo se ejecuta si `count > 0`.
- [ ] **Step 4:** `npm test -- maintenance-logs` → PASS.
- [ ] **Step 5: Commit** `feat(maintenance-logs): registra la documentación que faltaba al empezar`

### Task 3: Detalle de faltantes compartido (frontend)

**Files:**
- Create: `frontend/src/app/shared/utils/doc-gaps.ts` (+ spec), `frontend/src/app/shared/components/doc-gap-list/doc-gap-list.component.{ts,html,scss,spec.ts}`
- Modify: `shared.module.ts`; `server-doc-card`, `nas-doc-card`, `ups-doc-card` y `router-doc-check.ts` pasan a importar las etiquetas en vez de definirlas

**Interfaces (Produces):**

```ts
export interface DocGapGroup { name: string; items: string[] }
export interface DocCheckSource { type: TaskType; docCheck?: unknown }
export function docGapGroups(source: DocCheckSource | null): DocGapGroup[];
export function docGapTotal(groups: DocGapGroup[]): number;
```

- `SERVER_FIELD_LABELS`, `NAS_FIELD_LABELS`, `NAS_ERROR_LABELS`, `UPS_FIELD_LABELS`, `ROUTER_FIELD_LABELS` se exportan desde el util.
- `<app-doc-gap-list [groups]>`: una línea por grupo, nombre y datos separados por coma.

- [ ] **Step 1: Tests que fallan** de `docGapGroups`:
  - servidor `SRV-01` con `['serial','vm:APP01']` → `{ name: 'SRV-01', items: ['Serie', 'VM APP01'] }`.
  - NAS con `missing ['raid']` y `errors ['DRIVES_EXCEED_BAYS']` → `['RAID', 'Discos > bahías']`.
  - UPS `['mac']` → `['MAC']`.
  - router: clave `r:7:firmware` con etiqueta `RTR-01 · Firmware` → grupo `RTR-01`, item `Firmware` (se corta en el último ` · `); el resto de las claves, missing y errors, va al grupo `Redes y HA` con su etiqueta completa.
  - Veeam `vm-not-in-infradoc:APP01` → grupo `No está en InfraDoc`; `vm-not-in-vmware:OLD` → grupo `No está en VMware`.
  - equipos sin faltantes no generan grupo; `null` o tipo sin ficha → `[]`; clave desconocida → se muestra tal cual.
  - `docGapTotal` da lo mismo que `docGapCountOf` del backend en cada caso.
- [ ] **Step 2:** correr `doc-gaps.spec.ts` → FAIL.
- [ ] **Step 3: Implementar** el util, el componente y mover las etiquetas.
- [ ] **Step 4:** `doc-gaps`, `doc-gap-list`, `*doc-card*` y `router-doc-check` → PASS.
- [ ] **Step 5: Commit** `refactor(shared): etiquetas y detalle de faltantes de InfraDoc compartidos`

### Task 4: Los cinco formularios avisan y releen la ficha

**Files:**
- Modify: `TD/server-host-form`, `TD/qnap-form`, `TD/router-form`, `TD/ups-control-form`, `TD/veeam-form` (`.component.ts` de cada uno)
- Test: el spec de cada formulario

**Interfaces (Produces), igual en los cinco:**

```ts
@Output() docLoaded = new EventEmitter<unknown>();          // docCheck de la primera lectura completa
refreshDocCheck(...): Observable<unknown | null>;           // docCheck nuevo; null = no se pudo releer
```

- Servidores, NAS y routers: `refreshDocCheck()`, con su propio `InfradocService`.
- UPS: `refreshDocCheck(units$: Observable<UpsAsset[]>)`. Veeam: `refreshDocCheck(control$: Observable<VeeamControl>)`. El drawer les pasa el request.

**Reglas**
- `docLoaded` se emite una vez por tarea, solo con `readOnly = false` y ficha completa. No se emite si hubo error, si el router trae `networkLoadError`, si UPS no tiene unidades o si Veeam está en modo manual.
- `refreshDocCheck` atrapa el error y emite `null`; no prende `docLoadError` ni toca el formulario.
- Servidores y NAS reemplazan sus mapas de fichas.
- Routers: con `networkLoadError` → `null`. Reemplaza `routerDoc` solo si los pares HA son los mismos; si no, devuelve el `docCheck` nuevo y deja la pantalla igual. No llama a `buildHaPairsFromDoc`.
- UPS: actualiza cada unidad en su posición por `assetId`, sin reasignar el `@Input` ni reconstruir el form. Una unidad que ya no está en InfraDoc sale del `docCheck`; las nuevas no entran.
- Veeam: solo cambia `docMissing`. Si el formulario está en modo manual o un servidor que antes respondía ahora no, → `null`.

- [ ] **Step 1: Tests que fallan,** por formulario: emite `docLoaded` una sola vez con el `docCheck` esperado; no emite en solo lectura ni con error; al releer con un faltante menos, el `docCheck` lo refleja **y los valores ya cargados en el form siguen iguales**; con error emite `null`. Además: routers con `networkLoadError` y con un par HA nuevo; Veeam con un servidor caído al releer.
- [ ] **Step 2:** correr los cinco specs → FAIL.
- [ ] **Step 3: Implementar.** En servidores, NAS, routers y UPS, extraer de `buildPayload` el armado del `docCheck` a un método privado que usan los dos caminos.
- [ ] **Step 4:** los cinco specs → PASS.
- [ ] **Step 5: Commit** `feat(tasks): los formularios releen la ficha de InfraDoc sin perder lo cargado`

### Task 5: Cierre con aviso de documentación pendiente

**Files:**
- Modify: `TD/task-drawer.component.{ts,html,scss}`, `TD/confirm-close-dialog/*`, `core/services/maintenance-logs.service.ts`, `core/models/task.models.ts`
- Test: `task-drawer.component.spec.ts`, `confirm-close-dialog.component.spec.ts`, `maintenance-logs.service.spec.ts`

**Interfaces:**
- Consumes: `docLoaded`, `refreshDocCheck` (Task 4); `docGapGroups`, `docGapTotal`, `<app-doc-gap-list>` (Task 3); endpoint `doc-start` (Task 2).
- Produces: `MaintenanceLogsService.recordDocStart(taskId, { type, docCheck }): Observable<{ docGapStart: number | null }>`; `Task.docGapStart?: number | null`; `UpdateTaskStatusPayload.docGapReason?: string`.
- `ConfirmCloseDialogData.docGaps?: { groups: DocGapGroup[]; total: number; start: number | null }`; `ConfirmCloseDialogResult.docGapReason?: string`.

- [ ] **Step 1: Tests que fallan** del diálogo:
  - sin `docGaps` o con total 0 → igual que hoy, sin bloque nuevo.
  - total 3, inicio 5 → `Quedan 3 datos sin documentar en InfraDoc`, el detalle y `Completaste 2 de los 5 que faltaban al empezar.`
  - total 1 → `Queda 1 dato sin documentar en InfraDoc`; inicio null o menor o igual al total → sin la línea "Completaste".
  - botones `Volver y completar` (cierra con `null`) y `Cerrar igual` (`{ confirmed: true, docGapReason }`, sin espacios de más; vacío → `undefined`). `maxlength` 500. Intent `warn`.
  - `NOT_DONE` no muestra el bloque.
- [ ] **Step 2: Tests que fallan** del drawer:
  - `docLoaded` → llama a `recordDocStart` solo si `canExecute`, tarea activa, asignada y con config; un error no muestra toast. Guarda el `docGapStart` devuelto para el popup.
  - Completar en los cinco tipos: relee, y el popup y el log usan `{ ...payload, docCheck: nuevo }`; el resto del payload no cambia.
  - Relectura `null`, con error o de más de 20 s → sigue con el payload original.
  - Cambiar de tarea o destruir el drawer mientras relee → no abre el popup.
  - Doble clic en Completar → una sola relectura.
  - Otros tipos (Windows, antivirus, visitas, vencimientos) → abren el popup directo.
  - `Cerrar igual` manda `docGapReason` en el `updateStatus` de `DONE`, no en el de `IN_PROGRESS`.
- [ ] **Step 3:** correr los tres specs → FAIL.
- [ ] **Step 4: Implementar.** Estado `refreshingDoc`: el botón Completar de los cinco tipos muestra spinner + `Revisando InfraDoc…`, el resto del pie queda deshabilitado y el contenedor del formulario lleva `[attr.inert]`. La suscripción se corta en `ngOnChanges` (tarea nueva) y `ngOnDestroy`.
- [ ] **Step 5:** los tres specs → PASS.
- [ ] **Step 6: Commit** `feat(tasks): avisa al cerrar qué quedó sin documentar en InfraDoc`

### Task 6: Módulo `team` (backend)

**Files:**
- Create: `backend/src/team/{team.module,team.controller,team.service,team-sheet.builder,team-sheet.types}.ts`, `backend/src/team/dto/team-month.dto.ts`, specs de controller, service y builder
- Modify: `backend/src/app.module.ts`

**Interfaces:**
- Consumes: `TasksService.findAll({ technicianId?, year, month })`; columnas de Task 1.
- Produces: `GET /team/technicians?year=&month=` → `TeamTechnician[]`; `GET /team/technicians/:id/sheet?year=&month=` → `TeamSheet`.

```ts
interface TeamTechnician { id: string; name: string; avatarUrl: string | null }
interface SheetTask { taskId: string; clientId: string; clientName: string; type: TaskType; expirationType: string | null }
interface SheetDoc extends SheetTask {
  start: number | null; pending: number; completed: number | null; reason: string | null;
  docCheck: unknown;                       // del log; null en las documentadas
}
interface TeamSheet {
  technician: TeamTechnician; year: number; month: number;
  summary: {
    docControls: number; had: number; documented: number; notDocumented: number; pendingItems: number;
    unknownStart: number; unverified: number; total: number; closed: number; notDone: number; open: number;
    unchecked: number; deviationTickets: number;
  };
  notDocumented: SheetDoc[]; documented: SheetDoc[];
  unchecked: (SheetTask & { equipment: string; reason: string | null })[];
  notDone: (SheetTask & { reason: string | null })[];
}
export function buildTeamSheet(input: TeamSheetInput): Omit<TeamSheet, 'technician' | 'year' | 'month'>;
```

- [ ] **Step 1: Tests que fallan** del builder, una tarea por caso:

| inicio | final | estado | resultado |
|---|---|---|---|
| 5 | 3 | DONE | no documentó, pending 3, completed 2 |
| 5 | 0 | DONE | documentó, completed 5 |
| 0 | 0 | DONE | control con ficha, no había |
| 2 | 4 | ESCALATED | no documentó, completed 0 |
| null | 3 | DONE | no documentó, completed null |
| null | 0 | DONE | `unknownStart`, no suma a `had` |
| 4 | null | DONE | `unverified`, no suma a `docControls` |
| 5 | 5 | PENDING, IN_PROGRESS, NOT_DONE | no entra en documentación |

  Además: Windows o antivirus sin `doc_gap_count` no es `unverified`; `unchecked` toma `windows.servers`, `windowsHosts` y `bmc` (`BMC de <host>`) solo de tareas cerradas; tarea sin log no rompe; listas ordenadas por cliente; sin tareas → todo en 0.
- [ ] **Step 2: Tests que fallan** del service y controller:
  - lista de técnicos sin repetidos, por nombre, incluye a un ADMIN con perfil técnico y omite tareas sin técnico o cuyo técnico no tiene usuario.
  - técnico inexistente → 404; técnico sin tareas en el mes → ficha en cero.
  - los motivos (`select: false`) se piden de forma explícita; `deviationTickets` cuenta desvíos `CONFIRMED` con ticket.
  - `year/month` anterior a 2027-01, faltante o inválido → 400.
  - metadata de roles: ADMIN, TL, COORDINATOR.
- [ ] **Step 3:** `npm test -- team` → FAIL.
- [ ] **Step 4: Implementar.** `TeamService` busca tareas, motivos, payloads y desvíos, y delega todo el cálculo en `buildTeamSheet`. Sin ids no hace consultas.
- [ ] **Step 5:** `npm test -- team` → PASS y `npm run build` OK.
- [ ] **Step 6: Commit** `feat(team): ficha mensual del técnico`

### Task 7: Pantalla `/equipo`

**Files:**
- Create: `frontend/src/app/core/{models/team.models.ts,services/team.service.ts,guards/team.guard.ts}`, `frontend/src/app/features/team/{team.module,team-routing.module}.ts`, `features/team/team-sheet/team-sheet.component.{ts,html,scss}`, specs
- Modify: `app-routing.module.ts`, `core/shell/shell.component.{ts,html}` y su spec

**Interfaces:**
- Consumes: contratos de Task 6, `docGapGroups` y `<app-doc-gap-list>`, `typeLabel`/`expirationTypeLabel`.
- Produces: `TEAM_ROLES: UserRole[] = ['ADMIN', 'TL', 'COORDINATOR']` en `team.guard.ts`, usado por el guard y el sidebar; `NavItem.roles?: UserRole[]`.

- [ ] **Step 1: Tests que fallan:**
  - guard: los tres roles entran; TECHNICIAN va a `/dashboard`; sin sesión, a `/login`.
  - sidebar: `Equipo` debajo de `Clientes` para los tres roles, ausente para TECHNICIAN, con tooltip al contraer.
  - meses: abre en el actual; nunca antes de enero de 2027 ni después del actual (si el actual es anterior, enero de 2027).
  - al cambiar de mes conserva el técnico si sigue en la lista; si no, toma el primero. Una respuesta vieja no pisa a la nueva.
  - resumen con los textos del mockup: `Sí, en 5 de 8 controles` / `No`; `En 3 sí, en 2 no` / `Sí, todo` / `No`; `12 de 14` con `1 no realizada · 1 sin cerrar`; `1 equipo` / `No`. Notas `N controles sin dato de inicio` y `N sin verificar` solo si son mayores a 0.
  - card pendiente: detalle, `Completó 2 de 5 datos` si `completed > 0`, y el motivo o `Sin motivo cargado`.
  - secciones en orden: `Había y no se documentó`, `No se pudo controlar`, `Tareas no realizadas`, `Había y se documentó` (esta cerrada); las vacías no se muestran.
  - `Ver tarea` → `/tasks?client=&year=&month=`.
  - estados: cargando, mes sin tareas, sin controles con ficha y error con `Reintentar`.
- [ ] **Step 2:** correr los specs → FAIL.
- [ ] **Step 3: Implementar** según el mockup, con `app-card-shell`, `@expandCollapse` y `app-user-avatar`. Sin el selector de pantallas ni las métricas de Odoo del mockup; del contexto queda solo `Tickets abiertos por hallazgos`.
- [ ] **Step 4:** specs → PASS y `npx ng build` OK.
- [ ] **Step 5: Commit** `feat(team): pantalla Equipo con la ficha mensual`

### Task 8: Documentación y verificación final

**Files:**
- Create: `frontend/src/assets/docs/33-equipo.md`
- Modify: `docs-sections.ts` (`id: 'equipo'`, grupo `Módulos`, roles TL, COORDINATOR, ADMIN) y su spec, `11-ejecutar-tarea.md`, `03-panel-lateral.md`, `CLAUDE.md` (módulo `team`, regla 7, `/equipo`), `docs/deploy/2026-12-deploy-prod.md` (sección 8: deploy de Equipo, con su migración, antes de "Generar enero")

- [ ] **Step 1:** Escribir la documentación. En `33-equipo.md` explicar qué cuenta como "había", que cuenta el técnico asignado al cerrar, y qué significan "sin verificar" y "sin dato de inicio".
- [ ] **Step 2:** `cd backend && npm test && npm run build && npm run migration:check`; `cd frontend && npm test -- --watch=false && npx ng build` → todo OK.
- [ ] **Step 3: Prueba manual** en la base local, con enero de 2027 generado contra el Odoo de prueba. Un control de cada tipo con ficha: abrir, completar un dato en InfraDoc, cerrar sin reabrir y ver que baje el conteo; un cierre con motivo y otro sin; ver la ficha como TL y comprobar que un técnico no entra.
- [ ] **Step 4: Commit** `docs(team): manual y deploy de Equipo`
- [ ] **Step 5:** Avisar a Leandro. El merge a `develop` espera al deploy de fin de mes.
