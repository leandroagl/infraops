# Reorganización del Panel Admin + renombre Red→Alertas + limpieza de código muerto — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el Panel Admin agrupe sus secciones por naturaleza (Plataforma / Automatización / Por cliente / Acceso), que el módulo de UniFi se llame "Alertas" también en código y rutas, y eliminar el código muerto detectado.

**Architecture:** La barra plana de 6 pestañas (`mat-tab-nav-bar`) se reemplaza por una sub-nav vertical agrupada (`mat-nav-list`) con labels de sección. `network-config` se parte en dos páginas: sites UniFi (mapeo por cliente) y tickets automáticos de alertas (automatización). "Reglas de desvío" sale de Mantenimientos a su propia ruta. El backend no se renombra: `unifi/` está nombrado por la integración, igual que `veeam/` y `jetbackup/`.

**Tech Stack:** Angular 19 (NgModules, Angular Material), Karma/Jasmine (frontend), NestJS + Jest (backend).

**Spec:** conversación del 2026-12-02. El análisis de semántica del Admin, más las decisiones del usuario: mapeos por cliente **se quedan en Admin**, Red→Alertas en todos lados, borrar todo el código muerto.

## Global Constraints

- Branch: `refactor/admin-reorganization` desde `develop` (acordar antes del primer edit de código).
- TDD: test antes que la implementación. Los componentes nuevos o divididos llevan spec.
- Solo Angular Material. Nada de standalone. `mat-form-field` con `appearance="outline"`, sin override de altura.
- Labels de sección: 9px, uppercase, letter-spacing 0.8px, `var(--tx-lo)`. Colores solo con tokens de `tokens.scss`.
- Código en inglés, UI/commits/docs en español.
- Specs frontend: mockear el servicio que arrastra HttpClient (no `HttpClientTestingModule`). Agregar `NoopAnimationsModule` y los módulos Material usados.
- Frontend tests: `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless --include="<glob>"`. Backend: `cd backend && npx jest <pattern>`.
- Backend `unifi/` (endpoints `/unifi/*`) **no se toca**.

## Estructura final del Admin

| Grupo | Ítem | Ruta | Componente |
|---|---|---|---|
| Plataforma | Integraciones | `/admin/integraciones` | `IntegracionesComponent` (sin cambios) |
| Automatización | Mantenimientos | `/admin/mantenimientos` | `TaskConfigComponent` (sin reglas de desvío) |
| Automatización | Reglas de desvío | `/admin/reglas-desvio` | `DeviationRulesComponent` |
| Automatización | Vencimientos | `/admin/vencimientos` | `NotificationsConfigComponent` |
| Automatización | Alertas | `/admin/alertas` | `AlertsConfigComponent` (nuevo, ex card "Auto-tickets") |
| Por cliente | Backups | `/admin/backups` | `BackupsConfigComponent` |
| Por cliente | Sites UniFi | `/admin/sites-unifi` | `UnifiSitesComponent` (nuevo, ex card "Sites por cliente") |
| Acceso | Usuarios | `/admin/users` | `UsersComponent` |

Redirects: `/admin` → `/admin/integraciones`, `/admin/red` → `/admin/alertas`, `/network` → `/alertas`.

## Código muerto a eliminar (verificado por grep: sin uso fuera de sí mismo ni de su spec)

- `features/admin/notifications/`: no está declarado en ningún módulo (versión vieja de `/notifications`).
- `features/admin/technicians/` y `assign-technician-dialog/`: declarados pero sin ruta ni selector usado.
- `TechniciansService.assign()` / `.remove()` y el tipo `AssignTechnicianPayload` (solo los usaba lo anterior).
- Backend: `POST /technicians`, `DELETE /technicians/:id`, `TechniciansService.assign/remove`, `dto/assign-technician.dto.ts`. Los técnicos se crean solos desde `UsersService` (`users.service.ts:76,113`).
- `shared/components/kanban-board/` y `shared/components/task-card/` (task-card solo lo usaba kanban).
- `shared/utils/urgency.ts` → `daysFromToday()` (solo lo usaba kanban).

## Review Focus

1. Links guardados a `/network` y `/admin/red`: tienen que redirigir, no caer en una pantalla en blanco o en el wildcard. Lo cubren los tests de routing de Tasks 4 y 7.
2. Ítem activo en la sub-nav: tiene que resaltarse en todas las rutas, incluida la de redirect. Lo cubre el spec de layout de Task 7.
3. `/alertas` tiene que conservar exactamente los guards que tenía `/network` (hoy ninguno además del shell autenticado). Lo verifica Task 4.
4. `UnifiSitesComponent` sigue mandando `configuredSiteIds` al diálogo, para que se marquen los sites "ya configurados". Lo cubre el spec de Task 5.
5. `DeviationRulesComponent` en su propia ruta: el layout no tiene que romperse sin el wrapper de `task-config`. Es verificación visual en Task 6.

---

### Task 1: Backend — eliminar endpoints muertos de technicians

**Files:**
- Modify: `backend/src/technicians/technicians.controller.ts` (borrar `@Post()` y `@Delete(':id')`)
- Modify: `backend/src/technicians/technicians.service.ts` (borrar `assign`, `remove`)
- Delete: `backend/src/technicians/dto/assign-technician.dto.ts` (y la carpeta `dto/` si queda vacía)
- Modify: `backend/src/technicians/technicians.controller.spec.ts`, `technicians.service.spec.ts` (borrar los `describe('assign')` y `describe('remove')`)

**Interfaces:** Produce: `GET /technicians` sin cambios.

- [ ] **Step 1:** Borrar los `describe` de `assign` y `remove` en los dos specs.
- [ ] **Step 2:** Borrar los métodos, los endpoints, el DTO y los imports que queden huérfanos (`NotFoundException`/`ConflictException` si ya no se usan, `Roles` si queda sin uso).
- [ ] **Step 3:** `cd backend && npx jest technicians && npx tsc --noEmit -p tsconfig.json`. Expected: PASS, sin errores.
- [ ] **Step 4:** Commit `refactor(technicians): eliminar endpoints de alta/baja manual sin uso`

### Task 2: Frontend — eliminar código muerto

**Files:**
- Delete: `frontend/src/app/features/admin/notifications/` (completo)
- Delete: `frontend/src/app/features/admin/technicians/` (completo, incluye `assign-technician-dialog/`)
- Delete: `frontend/src/app/shared/components/kanban-board/`, `frontend/src/app/shared/components/task-card/`
- Modify: `frontend/src/app/features/admin/admin.module.ts` (quitar `TechniciansComponent`, `AssignTechnicianDialogComponent`)
- Modify: `frontend/src/app/shared/shared.module.ts` (quitar `TaskCardComponent`, `KanbanBoardComponent` de declarations/exports)
- Modify: `frontend/src/app/core/services/technicians.service.ts` (borrar `assign`, `remove`)
- Modify: `frontend/src/app/core/models/technician.models.ts` (borrar `AssignTechnicianPayload`)
- Modify: `frontend/src/app/shared/utils/urgency.ts` + `urgency.spec.ts` (borrar `daysFromToday` y su `describe`)

- [ ] **Step 1:** Borrar los archivos y referencias listados. Después de borrar, volver a correr grep de `daysUntilCycleClose|urgencyLabel|urgencyClass|typeBadge|expirationTypeLabel` y de los imports de módulos Material en `shared.module.ts`. Si algo quedó usado solo por lo borrado, borrarlo también.
- [ ] **Step 2:** `cd frontend && npx ng build`. Expected: build OK.
- [ ] **Step 3:** `npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/{shared,features/admin,core}/**/*.spec.ts"`. Expected: PASS.
- [ ] **Step 4:** Commit `refactor: eliminar código muerto (technicians admin, notifications admin viejo, kanban, task-card)`

### Task 3: Mover `task-create-dialog` a `features/tasks`

**Files:**
- Move: `frontend/src/app/features/admin/tasks/task-create-dialog/` → `frontend/src/app/features/tasks/task-create-dialog/` (`git mv`)
- Modify: `frontend/src/app/features/tasks/tasks.module.ts:41`, `features/tasks/tasks-unified.component.ts` (imports), imports relativos dentro del componente y su spec

- [ ] **Step 1:** `git mv` y arreglar las rutas de import (`../../../core` y similares).
- [ ] **Step 2:** `npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/features/tasks/**/*.spec.ts"` y `npx ng build`. Expected: PASS.
- [ ] **Step 3:** Commit `refactor(tasks): mover task-create-dialog a features/tasks`

### Task 4: Renombrar módulo `network` → `alerts` (ruta `/alertas`)

**Files:**
- Move: `features/network/` → `features/alerts/`. Archivos: `alerts.module.ts` (`AlertsModule`), `alerts-routing.module.ts` (`AlertsRoutingModule`), `alerts.component.*` (`AlertsComponent`, selector `app-alerts`), `components/alert-drawer/alert-drawer.component.*` (`AlertDrawerComponent`, selector `app-alert-drawer`)
- Move: `core/services/network.service.ts` → `core/services/alerts.service.ts` (`AlertsService`, sigue pegándole a `/unifi`)
- Move: `core/models/network.models.ts` → `core/models/alerts.models.ts`. Los tipos de dominio (`NetworkAlert`, `UnifiSiteConfig`, etc.) **no se renombran**: describen alertas de red UniFi
- Modify: `app-routing.module.ts:45-47` → `path: 'alertas'` + `{ path: 'network', redirectTo: 'alertas', pathMatch: 'full' }`
- Modify: `core/shell/shell.component.ts:13,28` → icon key `'alerts'`, route `'/alertas'`. `shell.component.html:151` → `item.icon === 'alerts'`
- Modify: consumidores de `NetworkService` en `features/admin/network-config/**`
- Test: `core/shell/shell.component.spec.ts`

- [ ] **Step 1: Test que falla:** en `shell.component.spec.ts`, `it('el ítem Alertas apunta a /alertas con icono alerts')`. Buscar en `component.navItems` (o el nombre real del array) el ítem con `label === 'Alertas'` y esperar `route === '/alertas'` y `icon === 'alerts'`.
- [ ] **Step 2:** Correrlo. Expected: FAIL.
- [ ] **Step 3:** Hacer el renombre con `git mv` y actualizar clases, selectores e imports. Conservar en `/alertas` los mismos guards que tenía `/network`.
- [ ] **Step 4:** `npx ng test ... --include="src/app/core/shell/**/*.spec.ts"` y `npx ng build`. Expected: PASS. Verificar `grep -rn "NetworkService\|NetworkModule\|NetworkComponent\|features/network\|'/network'" frontend/src`: solo tiene que quedar el redirect.
- [ ] **Step 5:** Commit `refactor(alerts): renombrar módulo network a alerts y ruta /network a /alertas`

### Task 5: Partir `admin/network-config` en `unifi-sites` + `alerts-config`

**Files:**
- Create: `features/admin/unifi-sites/unifi-sites.component.{ts,html,scss,spec.ts}`: `UnifiSitesComponent`, selector `app-unifi-sites`. Contenido = card "Sites por cliente" + `loadSites/openSiteDialog/deleteSite/toggle` actuales
- Move: `network-config/network-site-dialog/` → `unifi-sites/unifi-site-dialog/` (`UnifiSiteDialogComponent`, `UnifiSiteDialogData`, selector `app-unifi-site-dialog`)
- Create: `features/admin/alerts-config/alerts-config.component.{ts,html,scss,spec.ts}`: `AlertsConfigComponent`, selector `app-alerts-config`. Contenido = card "Tickets automáticos" (ex "Auto-tickets") + `autoForm/loadAutoConfig/saveAutoConfig`
- Delete: `features/admin/network-config/`
- Modify: `admin.module.ts` (declarations)

**Interfaces:**
- Consume: `AlertsService.getSites/updateSite/deleteSite/createSitesBulk/getAvailableSites/getAutoConfig/patchAutoConfig` (Task 4)
- Produce: `UnifiSitesComponent`, `AlertsConfigComponent` (los usa Task 7)

- [ ] **Step 1: Specs que fallan** (mock de `AlertsService` con `jasmine.createSpyObj`, `MatDialog` mockeado):
  - `UnifiSitesComponent`: `it('carga los sites al iniciar')` → `getSites` llamado y `component.sites` igual al mock. `it('al editar abre el diálogo con configuredSiteIds de los sites cargados')` → `dialog.open` recibe `data.configuredSiteIds` igual a `['s1','s2']`. `it('al eliminar quita el site del array local sin recargar')` → `getSites` llamado 1 sola vez y `sites` sin el borrado.
  - `AlertsConfigComponent`: `it('carga la config y la vuelca al form')` → `autoForm.value` refleja el mock. `it('guardar llama patchAutoConfig con el valor del form')`.
- [ ] **Step 2:** Correrlos. Expected: FAIL (no existen).
- [ ] **Step 3:** Mover la lógica y el markup existentes sin cambiar comportamiento. Los SCSS compartidos (`.nc-card*`) se copian a cada componente con prefijos `us-` / `ac-`, según el patrón por componente de `bc-`/`tc-`.
- [ ] **Step 4:** `npx ng test ... --include="src/app/features/admin/{unifi-sites,alerts-config}/**/*.spec.ts"`. Expected: PASS.
- [ ] **Step 5:** Commit `refactor(admin): separar sites UniFi y tickets automáticos de alertas en páginas propias`

### Task 6: Reglas de desvío como página propia

**Files:**
- Modify: `features/admin/task-config/task-config.component.html:57` (quitar `<app-deviation-rules>`)
- Test: `features/admin/task-config/task-config.component.spec.ts`

- [ ] **Step 1: Test que falla:** `it('no incluye las reglas de desvío')` → `fixture.nativeElement.querySelector('app-deviation-rules')` es `null`.
- [ ] **Step 2:** Correrlo. Expected: FAIL.
- [ ] **Step 3:** Quitar el tag. Si `DeviationRulesComponent` dependía de padding o gap del wrapper de task-config, darle un contenedor de página propio con el mismo patrón que `.tc-page`.
- [ ] **Step 4:** `npx ng test ... --include="src/app/features/admin/{task-config,deviation-rules}/**/*.spec.ts"`. Expected: PASS.
- [ ] **Step 5:** Commit `refactor(admin): reglas de desvío fuera de Mantenimientos`

### Task 7: Sub-nav agrupada + rutas

**Files:**
- Modify: `features/admin/admin-layout/admin-layout.component.{ts,html,scss}`
- Create: `features/admin/admin-layout/admin-layout.component.spec.ts`
- Modify: `features/admin/admin-routing.module.ts`, `admin.module.ts` (+ `MatListModule`, − `MatTabsModule` si nadie más lo usa)

**Interfaces:**
```typescript
interface AdminNavItem  { path: string; label: string; }
interface AdminNavGroup { label: string; items: AdminNavItem[]; }
readonly groups: AdminNavGroup[]; // valores = tabla "Estructura final del Admin"
```

- [ ] **Step 1: Spec que falla** (`RouterTestingModule.withRoutes(<rutas de admin>)`, `MatListModule`):
  - `it('expone 4 grupos en orden')` → `groups.map(g => g.label)` es `['Plataforma','Automatización','Por cliente','Acceso']`.
  - `it('cada ítem tiene la ruta esperada')` → `groups.flatMap(g => g.items.map(i => i.path))` es igual a las 8 rutas de la tabla, en orden.
  - `it('renderiza un label de sección por grupo')` → 4 elementos `.admin-nav__group-label`.
  - `it('/admin/red redirige a /admin/alertas')` → `router.navigateByUrl('/red')` y después `location.path()` es `'/alertas'` (relativo al routing hijo de test).
  - `it('marca activo el ítem de la ruta actual')` → después de navegar a `/sites-unifi`, solo 1 `.admin-nav__item--active` y su texto es `Sites UniFi`.
- [ ] **Step 2:** Correrlo. Expected: FAIL.
- [ ] **Step 3:** Implementar. Layout de 2 columnas (nav ~200px + `router-outlet`). `mat-nav-list` con `a mat-list-item [routerLink] routerLinkActive="admin-nav__item--active"`. Label de grupo con el estilo de label de sección del design system. Rutas: las 8 de la tabla, más `''→integraciones` y `red→alertas`.
- [ ] **Step 4:** `npx ng test ... --include="src/app/features/admin/**/*.spec.ts"` y `npx ng build`. Expected: PASS.
- [ ] **Step 5:** Verificación visual con `npm start` (Leandro): navegar las 8 secciones, `/admin/red`, `/network`.
- [ ] **Step 6:** Commit `feat(admin): navegación agrupada por Plataforma / Automatización / Por cliente / Acceso`

### Task 8: Documentación

**Files:**
- Modify: `docs/manual-usuario.md:177` (describir los grupos y las 8 secciones) y las referencias "Admin → pestaña X" (`:226`, `:232`, `:313`, etc.), sumando Reglas de desvío, Alertas y Sites UniFi
- Modify: `CLAUDE.md` → sección `/admin` de "Vistas definidas" con la nueva estructura, y agregar `/alertas`
- Modify: `README.md` si menciona `/network` o las pestañas del Admin

- [ ] **Step 1:** Actualizar los textos. `grep -rn "/network\|admin/red\|pestaña" docs/manual-usuario.md CLAUDE.md README.md` para encontrar lo que falte.
- [ ] **Step 2:** Commit `docs: reflejar reorganización del Panel Admin y ruta /alertas`

No corresponde actualizar la cadena de mails de automatización: es un refactor, no automatiza un proceso nuevo.
