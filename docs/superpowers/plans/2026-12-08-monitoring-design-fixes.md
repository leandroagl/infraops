# Monitoreo — ajustes de diseño post fase 1 · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pulir `/monitoreo` (clientes archivados, KPIs, toolbar, drawer, botón config) y mover su configuración a Admin → Monitoreo.

**Architecture:** Backend: un filtro de clientes activos en `MonitoringService.getSource`. Frontend: ajustes en `features/monitoring`, una pill-summary de jobs extraída a `shared/`, y una página nueva `admin/monitoring-config` con tabs que reutiliza los componentes de config existentes.

**Tech Stack:** NestJS + Jest (backend) · Angular 19 + Angular Material + Karma/Jasmine (frontend).

**Spec:** `docs/superpowers/specs/2026-12-08-monitoring-design-fixes-design.md`

## Global Constraints
- Branch `feature/monitoring`. TDD: test primero. Commits en español.
- Solo Angular Material para interactivos; `mat-form-field` solo `appearance="outline"`; sin standalone components.
- Íconos SVG inline, stroke, `currentColor`.
- Sin `::ng-deep`; colores solo por tokens de `tokens.scss`.
- Correr tests frontend: `cd frontend && npx ng test --watch=false --include='**/<ruta>/*.spec.ts'` (Karma). Backend: `cd backend && npx jest <ruta>`.

## Review Focus
- Cliente con `isActive=false` pero con backups habilitados o site UniFi habilitado: no debe aparecer en ninguna fuente (Task 1 lo testea para BACKUP y NETWORK).
- Ítem de vencimiento sin cliente vinculado en InfraOps (`clientId null`): se descarta, no queda como "cliente fantasma" (Task 1).
- Usuario no ADMIN en `/monitoreo`: no ve el botón de config (Task 2).
- `/admin/alertas` y `/admin/vencimientos` (bookmarks viejos) llegan a `/admin/monitoreo` en el tab correcto (Task 4).
- Drawer de ítem BACKUP `no_data` sin jobs: la summary no muestra pills vacías (Task 3).

---

### Task 1: Backend — descartar clientes inactivos o no vinculados

**Files:**
- Modify: `backend/src/monitoring/monitoring.service.ts` (`getSource`, caso `EXPIRATION` de `readItems`)
- Test: `backend/src/monitoring/monitoring.service.spec.ts`

**Interfaces:**
- Produces: `getSource(source)` devuelve solo ítems con `clientId` ∈ ids de `Client` con `isActive: true`.

- [ ] **Step 1: Tests que fallan** (en `describe('MonitoringService')`):
  - `getSource(BACKUP) descarta ítems de clientes inactivos`: `clientRepo.find` → `[{ id: 'c1', isActive: true }]`, statuses con clientes `c1` y `c2` → solo ítems de `c1`.
  - `getSource(NETWORK) descarta ítems de clientes inactivos`: igual con alertas de `c1` y `c2`.
  - `getSource(EXPIRATION) descarta ítems sin cliente vinculado o inactivo`: infradoc items de clientId 7 (→ `c1` activo) y 8 (sin match) → solo el de 7.
  - Actualizar los `beforeEach`/mocks existentes para que `clientRepo.find` devuelva los clientes que usan sus fixtures (hoy devuelve `[]` y los tests de BACKUP/NETWORK/getItem/createTicket se romperían).
- [ ] **Step 2:** `cd backend && npx jest src/monitoring/monitoring.service.spec.ts` → FAIL en los 3 nuevos.
- [ ] **Step 3: Implementar.** En `getSource`, tras `readItems`, cargar una vez `clientRepo.find({ where: { isActive: true } })` y filtrar `items.filter(i => i.clientId !== null && activeIds.has(i.clientId))`. En `EXPIRATION`, el `find` de clientes pasa a `{ infradocId: Not(IsNull()), isActive: true }`. El guard `400 cuando clientId es null` de `createTicket` se mantiene (defensa).
- [ ] **Step 4:** mismo comando → PASS (suite completa del archivo).
- [ ] **Step 5: Commit** `fix(monitoring): excluir clientes archivados o no vinculados`

---

### Task 2: `/monitoreo` — KPIs, toolbar y botón de config

**Files:**
- Modify: `frontend/src/app/features/monitoring/monitoring.component.{html,ts,scss}`, `monitoring.module.ts`
- Modify: `frontend/src/app/features/monitoring/monitoring-view.utils.ts` (+ spec) — quitar `upcoming` y `okClients` de `MonitoringKpis`
- Delete: `frontend/src/app/features/monitoring/components/monitoring-config/*` (se recrea en Task 4)
- Test: `monitoring.component.spec.ts`, `monitoring-view.utils.spec.ts`

**Interfaces:**
- Produces: `MonitoringKpis = { crit, critClients, warn, warnClients, noTicket, oldest }`. `MonitoringComponent.openConfig(): void` → `router.navigate(['/admin/monitoreo'])`.

- [ ] **Step 1: Tests que fallan:**
  - `no muestra KPIs Próximos ni Clientes OK`: `[data-kpi="upcoming"]` y `[data-kpi="ok"]` son `null`.
  - `botón config es icon-only y navega a /admin/monitoreo` (ADMIN): `[data-testid="config"]` tiene atributo `mat-icon-button`, `textContent.trim() === ''`, click → `router.navigate` llamado con `['/admin/monitoreo']`.
  - `no ADMIN no ve el botón config`.
  - Borrar los tests de `KPI Próximos…`, del toggle de config (`.kpi-strip` se oculta/reaparece) y de `upcoming`/`okClients` en utils.
- [ ] **Step 2:** `npx ng test --watch=false --include='**/features/monitoring/**/*.spec.ts'` → FAIL.
- [ ] **Step 3: Implementar.**
  - HTML: quitar `kpi-spacer`, KPI `upcoming` y `ok`; quitar `configOpen`/`app-monitoring-config` y los `*ngIf="!configOpen"`. Botón config = copia del de `features/backups/backups.component.html` (`mat-icon-button`, SVG 14×14, `matTooltip="Configuración de monitoreo"`, `data-testid="config"`), ubicado después de "Actualizar".
  - TS: quitar `configOpen`/`toggleConfig`; inyectar `Router`; `openConfig()`.
  - Toolbar: envolver en `.filter-bar` con las mismas reglas que `schedules/config-tab/config-tab.component.scss` (`.filter-bar`, `.grp-filter`: altura 36px, fondo transparente, borde `var(--border)`, radio `var(--radius-sm)`); aplicar `grp-filter` a los dos `mat-button-toggle-group`. Si las reglas pasan a usarse en 2 lugares, moverlas a `frontend/src/styles/components.scss` como `.grp-filter`/`.filter-bar` globales y borrar la copia local de schedules.
  - Módulo: sacar `MonitoringConfigComponent`, `MatTabsModule`, `ReactiveFormsModule` si quedan sin uso; sumar `MatTooltipModule`.
- [ ] **Step 4:** mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(monitoring): KPIs simplificados, filtros estilo schedules y config en admin`

---

### Task 3: Drawer con el patrón de Mis Tareas + jobs como Backups

**Files:**
- Create: `frontend/src/app/shared/components/backup-jobs-summary/backup-jobs-summary.component.{ts,html,scss,spec.ts}` (declarar/exportar en `shared.module.ts`)
- Modify: `frontend/src/app/features/backups/components/backup-client-drawer/backup-client-drawer.component.{html,ts}` — usar el summary compartido (sacar `okCount/warnCount/critCount`)
- Modify: `frontend/src/app/features/monitoring/components/monitoring-drawer/monitoring-drawer.component.{html,scss,ts,spec.ts}`

**Interfaces:**
- Produces: `<app-backup-jobs-summary [jobs]="BackupJobStatus[]">` — pills `N Success` / `N Warning` / `N Failed` (solo las > 0) con las clases `d-sum-pill ok|warn|crit` actuales; contenido proyectado (`<ng-content>`) a la derecha tras `.d-sum-sep` (Backups proyecta su `d-sync`).

- [ ] **Step 1: Tests que fallan:**
  - summary: `jobs` con 2 Success + 1 Failed → textos `2 Success` y `1 Failed`, sin pill Warning; `jobs=[]` → sin pills.
  - drawer: `header fila 1: ícono + nombre del cliente` (`.d-client` = `clientName`); `fila 2 (.d-meta): badge de fuente, badge de estado y link al ticket Odoo cuando hay ticket`; `BACKUP muestra app-backup-jobs-summary arriba de la tabla`.
  - Ajustar tests existentes que buscan `.d-title` (`title · cliente`) al nuevo layout: el título del ítem pasa al cuerpo (sección Estado).
- [ ] **Step 2:** `npx ng test --watch=false --include='**/{backup-jobs-summary,monitoring-drawer,backup-client-drawer}/*.spec.ts'` → FAIL.
- [ ] **Step 3: Implementar.** Header y contenedor copiando estructura y estilos de `features/technician/task-drawer/task-drawer.component.{html,scss}` (`.d-hdr` columna, `.d-hdr__top`, `.d-icon` 36px con color por fuente, `.d-client`, `.d-close`, `.d-meta`, `.d-odoo-link`). Fuente usa los colores de `_monitoring-badges.scss`. Secciones del cuerpo con el mismo label/espaciado que task-drawer. Bloque BACKUP: `app-backup-jobs-summary` + `app-backup-jobs-table` tal como en `backup-client-drawer`. Botón "Abrir ticket" se mantiene en la sección Ticket.
- [ ] **Step 4:** mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(monitoring): drawer con el patrón de Mis Tareas y resumen de jobs compartido`

---

### Task 4: Admin → Monitoreo

**Files:**
- Create: `frontend/src/app/features/admin/monitoring-config/monitoring-config.component.{ts,html,scss,spec.ts}` (página con tabs)
- Create: `frontend/src/app/features/admin/monitoring-config/backup-ticket-route/backup-ticket-route.component.{ts,html,scss,spec.ts}` (contenido del ex `MonitoringConfigComponent`, misma lógica y spec adaptado)
- Modify: `admin.module.ts` (declarar ambos, sumar `MatTabsModule`), `admin-routing.module.ts`, `admin-layout/admin-layout.component.ts` (+ spec)

**Interfaces:**
- Consumes: `AlertsConfigComponent` (`app-alerts-config`), `NotificationsConfigComponent` (selector actual), `MonitoringService.getSettings/patchSettings('backup')`.
- Produces: ruta `/admin/monitoreo?tab=backups|red|vencimientos` (default `backups`).

- [ ] **Step 1: Tests que fallan:**
  - página: 3 tabs con labels `Backups`, `Red`, `Vencimientos`; `?tab=red` abre el índice 1; cambiar de tab actualiza `queryParams.tab`.
  - layout: grupo Automatización = `Mantenimientos`, `Reglas de desvío`, `Monitoreo` (path `/admin/monitoreo`); no hay `Vencimientos` ni `Alertas`.
  - backup-ticket-route: tests del ex `monitoring-config.component.spec.ts` movidos.
- [ ] **Step 2:** `npx ng test --watch=false --include='**/features/admin/{monitoring-config,admin-layout}/**/*.spec.ts'` → FAIL.
- [ ] **Step 3: Implementar.** Tabs (`mat-tab-group`, `animationDuration="0"`, `mat-stretch-tabs="false"` como Schedules) con `<app-backup-ticket-route>`, `<app-alerts-config>`, `<app-notifications-config>`. Rutas: `monitoreo` → `MonitoringConfigComponent`; redirects con función (Angular 19 la soporta; un string no lleva query): `alertas` y `red` → `redirectTo: () => '/admin/monitoreo?tab=red'`, `vencimientos` → `redirectTo: () => '/admin/monitoreo?tab=vencimientos'`, con `pathMatch: 'full'`. Revisar links internos a `/admin/alertas`/`/admin/vencimientos` (`grep -rn "admin/alertas\|admin/vencimientos" frontend/src`) y apuntarlos a la nueva ruta.
- [ ] **Step 4:** mismo comando + suite completa `npx ng test --watch=false` → PASS.
- [ ] **Step 5: Commit** `feat(admin): sección Monitoreo con config de backups, red y vencimientos`

---

### Task 5: Docs

**Files:** `docs/manual-usuario.md`, `CLAUDE.md` (sección `/admin` y `/monitoreo`), `README.md` si menciona Admin → Alertas/Vencimientos.

- [ ] **Step 1:** Actualizar: Admin → Automatización → **Monitoreo** (tabs Backups/Red/Vencimientos) reemplaza Vencimientos y Alertas; `/monitoreo` excluye clientes archivados; botón de config lleva a Admin. Regla 6 de CLAUDE.md: "Admin → Automatización → Monitoreo → Vencimientos".
- [ ] **Step 2:** `grep -rn "Admin → Alertas\|Admin → Vencimientos\|/admin/alertas\|/admin/vencimientos" docs CLAUDE.md README.md` → sin restos (salvo historial de specs/plans).
- [ ] **Step 3: Commit** `docs(monitoring): config en Admin → Monitoreo`
