# Rediseño del Dashboard Operativo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rediseñar `/dashboard` con estética card-based, satisfacción por 3 caritas Odoo, card de abiertos por estado, KPIs mensuales, IDs en chips, reloj con segundos y refresh 60s sin parpadeo.

**Architecture:** El backend (`OdooDashboardService`) cambia el contrato de `satisfaction` (3 buckets por valor de rating en vez de 1–5 estrellas), suma `openByStage` (vía `read_group`) y los contadores mensuales; `DashboardService`/`DashboardStatsDto` los exponen. El frontend reskinea el `DashboardComponent` según el mockup aprobado, con reloj en vivo y polling resiliente.

**Tech Stack:** NestJS · TypeORM · Odoo JSON-RPC · Angular (no standalone) · Angular Material · RxJS · Jest · Angular Testing.

**Spec:** `docs/superpowers/specs/2026-11-29-dashboard-redesign-design.md` · Spec visual: `docs/mockups/dashboard-odoo-v2.html`

## Global Constraints

- Sin standalone components en Angular; solo Angular Material para interactivos.
- Sin `any` en TypeScript. TDD: test antes de implementación.
- No hardcodear nombres de stages de Odoo para filtrar (desglose dinámico por `sequence`).
- `appearance="outline"` en `mat-form-field` (no aplica acá, no hay forms nuevos).
- Idioma: código en inglés, commits/docs en español.

## Review Focus

- **Odoo caído:** `GET /dashboard/stats` propaga `ServiceUnavailableException`; el frontend **mantiene el último `stats`** en pantalla con indicador de reconexión, no blanquea (Task 4).
- **Sin ratings este mes:** `satisfaction.satisfactionPct = null`, las 3 caritas con `count:0, pct:0` (Task 1).
- **`read_group` con `stage_id:false` o campo de conteo `__count`:** filtrar filas sin `stage_id` y leer `__count` (Task 2).
- **Ningún stage abierto cae en "espera":** el frontend no debe romper ni renderizar un encabezado de grupo vacío (Task 4).
- **Técnico con muchos vencidos:** los chips de ID no deben desbordar la card — cap de N visibles + "+N" (Task 5).

---

### Task 1: Backend — satisfacción por 3 caritas

**Files:**
- Modify: `backend/src/integrations/odoo/odoo-dashboard.service.ts`
- Test: `backend/src/integrations/odoo/odoo-dashboard.service.spec.ts`

**Interfaces:**
- Produces: reemplaza el tipo de `OdooTicketStats['satisfaction']` por

```typescript
export interface SatisfactionStats {
  satisfactionPct: number | null;     // round(happy / total * 100); null si total === 0
  total: number;
  faces: {
    happy:   { count: number; pct: number };   // rating >= 4
    neutral: { count: number; pct: number };    // rating > 2 && rating < 4
    unhappy: { count: number; pct: number };    // rating <= 2
  };
}
```

- [ ] **Step 1: Reescribir tests de satisfacción** en `odoo-dashboard.service.spec.ts`:
  - Renombrar `computes satisfaction avg correctly from ratings`: mock `rating.rating` devuelve `[{rating:5},{rating:5},{rating:4},{rating:3},{rating:1}]` → `satisfaction.total` 5, `satisfactionPct` 60, `faces.happy.count` 3, `faces.happy.pct` 60, `faces.neutral.count` 1, `faces.unhappy.count` 1.
  - En `returns zeros and null satisfaction when no tickets exist`: cambiar `satisfaction.avg` → `satisfaction.satisfactionPct` toBeNull, y agregar `faces.happy.count` 0.
  - En `excluye ratings con valor 0.0`: ahora se hace **una sola** query a `rating.rating` (se elimina mes anterior) → `expect(capturedRatingDomains).toHaveLength(1)` y que contenga `"rating",">",0`.

- [ ] **Step 2: Correr tests para verificar que fallan**
  Run: `cd backend && npx jest odoo-dashboard.service.spec --no-coverage`
  Expected: FAIL

- [ ] **Step 3: Implementar el cambio** en `odoo-dashboard.service.ts`:
  - Cambiar la interface `satisfaction` por `SatisfactionStats` (exportada).
  - Eliminar la query `ratingsPrevRaw` del `Promise.all` y su variable.
  - Reescribir `computeSatisfaction(nowRatings: Array<{ rating: number }>): SatisfactionStats`: bucketizar por valor (`>=4` happy, `<=2` unhappy, resto neutral); `pct` de cada carita `= total>0 ? round(count/total*100) : 0`; `satisfactionPct = total>0 ? round(happy/total*100) : null`. Quitar el parámetro `prevRatings`.

- [ ] **Step 4: Correr tests para verificar que pasan**
  Run: `cd backend && npx jest odoo-dashboard.service.spec --no-coverage`
  Expected: PASS

- [ ] **Step 5: Commit**
  `git commit -m "feat(dashboard): satisfacción por 3 caritas Odoo (rating_text)"`

---

### Task 2: Backend — abiertos por estado + contadores mensuales

**Files:**
- Modify: `backend/src/integrations/odoo/odoo-dashboard.service.ts`
- Test: `backend/src/integrations/odoo/odoo-dashboard.service.spec.ts`

**Interfaces:**
- Consumes: `resolveAllStageData` (ya existente: `doneStageIds`, `foldedStageIds`, `stageSequences`).
- Produces: agrega a `OdooTicketStats`:

```typescript
createdThisMonth: number;
closedThisMonth: number;
openByStage: { total: number; stages: Array<{ name: string; count: number }> };
```

- [ ] **Step 1: Escribir tests fallidos** en `odoo-dashboard.service.spec.ts`:
  - `cuenta creadas y cerradas del mes`: capturar domains de `search_count`; existe un domain con `"create_date",">=","<YYYY>-<MM>-01 00:00:00"` (regex `/"create_date",">=","\d{4}-\d{2}-01 00:00:00"/`) y otro con `stage_id in [100]` + `"close_date",">=","\d{4}-\d{2}-01`.
  - `openByStage ordena por sequence y suma total`: mock `read_group` de `helpdesk.ticket` devuelve `[{stage_id:[8,'Espera cliente'],__count:11},{stage_id:[5,'En curso'],__count:23}]` (stage 5 seq 5, stage 8 agregar al mock de `helpdesk.stage` con seq 10) → `openByStage.total` 34, `openByStage.stages[0].name` `'En curso'` (seq menor primero), `stages[0].count` 23.
  - `openByStage filtra filas con stage_id false`: `read_group` devuelve `[{stage_id:false,__count:4},{stage_id:[5,'En curso'],__count:2}]` → `stages` tiene length 1, `total` 2.

- [ ] **Step 2: Correr tests para verificar que fallan**
  Run: `cd backend && npx jest odoo-dashboard.service.spec --no-coverage`
  Expected: FAIL

- [ ] **Step 3: Implementar** en `odoo-dashboard.service.ts`:
  - Calcular `openStageIds = [...stageSequences.keys()].filter(id => !excludedFromOpen.includes(id))`.
  - Agregar al `Promise.all` (round 2): `createdThisMonth` y `closedThisMonth` (`search_count` con rango `monthStart..nextMonthStart`, mismo patrón que los `today` pero mensual), y `openByStageRaw`:
    `callKw<Array<{ stage_id: [number,string] | false; __count: number }>>('helpdesk.ticket','read_group',[[['team_id','in',teamIds],['stage_id','in',openStageIds]], [], ['stage_id']], { lazy: false })` — si `openStageIds` vacío, `Promise.resolve([])`.
  - `buildOpenByStage(rows, stageSequences)`: filtrar `Array.isArray(r.stage_id)`, mapear `{id, name, count: r.__count}`, ordenar por `stageSequences.get(id) ?? 0`, devolver `{ total: suma, stages: [{name,count}] }`.
  - Sumar los tres campos al objeto retornado por `getTicketStats`.

- [ ] **Step 4: Correr tests para verificar que pasan**
  Run: `cd backend && npx jest odoo-dashboard.service.spec --no-coverage`
  Expected: PASS

- [ ] **Step 5: Commit**
  `git commit -m "feat(dashboard): abiertos por estado (read_group) y contadores mensuales"`

---

### Task 3: Backend — DashboardService + DTO

**Files:**
- Modify: `backend/src/dashboard/dto/dashboard-stats.dto.ts`
- Modify: `backend/src/dashboard/dashboard.service.ts`
- Test: `backend/src/dashboard/dashboard.service.spec.ts`

**Interfaces:**
- Consumes: `OdooDashboardService.getTicketStats()` (shape de Tasks 1–2).
- Produces: `DashboardStatsDto` con `kpi` extendido y `openByStage`:

```typescript
kpi: {
  createdToday: number; createdThisMonth: number;
  closedToday: number; closedThisMonth: number;
  unassigned: number; slaResolutionPct: number;
};
openByStage: { total: number; stages: Array<{ name: string; count: number }> };
// satisfaction pasa al shape SatisfactionStats de Task 1
```

- [ ] **Step 1: Actualizar tests** en `dashboard.service.spec.ts`: el mock de `getTicketStats` incluye `createdThisMonth`, `closedThisMonth`, `openByStage`, y `satisfaction` con el shape nuevo. Assert: `getStats()` devuelve `kpi.createdThisMonth`/`kpi.closedThisMonth` desde el mock y `openByStage` passthrough. Ajustar cualquier assert viejo sobre `satisfaction.avg`.

- [ ] **Step 2: Correr test para verificar que falla**
  Run: `cd backend && npx jest dashboard.service.spec --no-coverage`
  Expected: FAIL

- [ ] **Step 3: Implementar**: en `dashboard-stats.dto.ts` actualizar `kpi`, el tipo de `satisfaction` (a `SatisfactionStats`) y agregar `openByStage`. En `dashboard.service.ts` mapear `createdThisMonth`, `closedThisMonth` al `kpi` y pasar `openByStage` y `satisfaction`.

- [ ] **Step 4: Correr test para verificar que pasa**
  Run: `cd backend && npx jest dashboard.service.spec --no-coverage`
  Expected: PASS

- [ ] **Step 5: Smoke test** backend: `GET /dashboard/stats` con JWT → 200 con `kpi.createdThisMonth` y `openByStage` presentes.

- [ ] **Step 6: Commit**
  `git commit -m "feat(dashboard): expone KPIs mensuales y abiertos por estado en /dashboard/stats"`

---

### Task 4: Frontend — modelos + lógica del componente

**Files:**
- Modify: `frontend/src/app/features/dashboard/dashboard.models.ts`
- Modify: `frontend/src/app/features/dashboard/dashboard.component.ts`
- Test: `frontend/src/app/features/dashboard/dashboard.component.spec.ts`

**Interfaces:**
- Produces: `DashboardStats` espeja el DTO de Task 3 (`kpi` extendido, `satisfaction` con `satisfactionPct`/`faces`, `openByStage`). Helpers del componente:
  `activeStages()` / `waitingStages()` (particionan `openByStage.stages` por `/espera|wait/i` en el nombre), `stageBarPct(count)` (sobre el máximo), `clockTime`/`clockDate` en vivo.

- [ ] **Step 1: Escribir tests fallidos** en `dashboard.component.spec.ts`:
  - `updateClock produce HH:MM:SS`: tras `updateClock()`, `component.clockTime` matchea `/^\d{2}:\d{2}:\d{2}$/`.
  - `hace polling cada 60 segundos`: con `fakeAsync`, tras `tick(60000)` el `DashboardService.getStats` fue llamado 2 veces.
  - `mantiene el último stats ante error`: primer `getStats` emite stats; segundo emite error → `component.stats` sigue definido y `component.error` es `true`.
  - `particiona stages en activos y en espera`: dado `openByStage.stages` con `'En curso'` y `'Espera de cliente'`, `activeStages()` contiene el primero y `waitingStages()` el segundo.

- [ ] **Step 2: Correr tests para verificar que fallan**
  Run: `cd frontend && npx ng test --include=**/dashboard/dashboard.component.spec.ts --watch=false`
  Expected: FAIL

- [ ] **Step 3: Implementar** en `dashboard.models.ts` (nuevos shapes) y `dashboard.component.ts`:
  - `updateClock()`: `toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})`.
  - Constante de refresh `60_000` (reemplaza `120_000`).
  - `loadStats()` en error: **no** setear `stats=null`; solo `this.error=true`. En next: `this.error=false`.
  - Helpers `activeStages()`, `waitingStages()`, `stageBarPct(count)`; eliminar helpers del gauge/estrellas que ya no se usan. Mantener `visibleTickets`/`hiddenTicketsCount` para el cap de chips.

- [ ] **Step 4: Correr tests para verificar que pasan**
  Run: `cd frontend && npx ng test --include=**/dashboard/dashboard.component.spec.ts --watch=false`
  Expected: PASS

- [ ] **Step 5: Commit**
  `git commit -m "feat(dashboard): modelos y lógica del componente (reloj 60s, stages, satisfacción)"`

---

### Task 5: Frontend — reskin del template y estilos

**Files:**
- Modify: `frontend/src/app/features/dashboard/dashboard.component.html`
- Modify: `frontend/src/app/features/dashboard/dashboard.component.scss`

**Interfaces:**
- Consumes: bindings y helpers de Task 4; `DashboardStats`.

- [ ] **Step 1: Reescribir `dashboard.component.html`** trasladando la estructura de `docs/mockups/dashboard-odoo-v2.html` a Angular:
  - Topbar: logo `InfraOps`, separador, título `Dashboard Operativo Soporte Técnico`; refresh dot + `getLastRefreshedLabel`; reloj `clockTime`/`clockDate`.
  - `.kpi-strip` con 6 `.kpi-zone`: Creadas hoy, Creadas mes (`kpi.createdThisMonth`), Cerradas hoy, Cerradas mes (`kpi.closedThisMonth`), Sin asignar, SLA Resolución.
  - Grid 3×2: Horas (orden `topClients` desc ya viene del backend) · Satisfacción (caritas SVG + `satisfactionPct` + `faces`) · SLA · Abiertos-por-estado (`openByStage.total` grande + `activeStages()`/`waitingStages()` con punto+barra+conteo) · Sin-asignar-vencidas (IDs en `.id-chip`) · Vencidas-por-técnico (IDs en `.id-chip`, cap `visibleTickets` + "+N").
  - Estado de error: banner sutil de reconexión que **convive** con el último `stats` (no reemplaza la grilla).

- [ ] **Step 2: Reescribir `dashboard.component.scss`** con los estilos del mockup v2 (`.kpi-strip`/`.kpi-zone` con chrome de card, `.card`, `.badge`, `.id-chip`, `.face`, `.stage-*`, etc.), usando tokens `var(--...)`. Omitir reglas globales ya existentes.

- [ ] **Step 3: Correr el spec del componente** (debe seguir verde con el template nuevo)
  Run: `cd frontend && npx ng test --include=**/dashboard/dashboard.component.spec.ts --watch=false`
  Expected: PASS

- [ ] **Step 4: Verificación visual**
  Run: `cd frontend && npm start` → navegar a `/dashboard`.
  Expected: coincide con el mockup v2; reloj corre con segundos; refresh cada 60s sin parpadeo; chips de técnico no desbordan.

- [ ] **Step 5: Commit**
  `git commit -m "feat(dashboard): reskin card-based del template y estilos"`
