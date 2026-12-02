# Integraciones Admin — Acordeón · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reemplazar la grilla de 3 columnas de Admin → Integraciones por un acordeón de 2 columnas (un panel abierto a la vez), sin tocar lógica de guardado/test/máscara.

**Architecture:** Nuevo sub-componente `IntegrationPanelComponent` (declarado en `AdminModule`) que envuelve un `mat-expansion-panel` con header custom (icono · nombre · descripción · badge) y `mat-action-row` (Probar / Guardar / última modificación); el form de cada integración entra por `<ng-content>`. `IntegracionesComponent` pone los 8 paneles dentro de un `<mat-accordion>` (multi=false → uno abierto a la vez) estilado como grilla CSS de 2 columnas con `align-items: start` (el hermano no se estira).

**Tech Stack:** Angular 17 · Angular Material 17 (`MatExpansionModule`, harness `@angular/material/expansion/testing`) · Karma/Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-02-integraciones-accordion-design.md`

## Global Constraints

- Branch: `feature/admin-integraciones-accordion` (ya creado desde `develop`).
- Sin standalone components; declarar en `admin.module.ts`.
- Sin `::ng-deep`; overrides de Material vía custom properties (`--mat-expansion-*`) y clases.
- Solo tokens de `tokens.scss`; estados `--ok` / `--crit` / neutral (clases `.ok/.err/.unk` ya existentes).
- `mat-form-field appearance="outline"`, sin tocar altura (32px global).
- No tocar backend, `IntegrationConfigService`, DTOs, `build*PatchDto`, `save*`, `test*`, `toggle*`, `MASK`.
- Grilla 2 columnas, `max-width: 1500px`. Animación: la del panel Material (225ms `cubic-bezier(0.4,0,0.2,1)`, ≈ `--transition`), no se reimplementa.
- Tests: SOLO el spec filtrado (una instancia ChromeHeadless), nunca la suite completa ni `ng serve` en paralelo:
  `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/features/admin/integraciones/**/*.spec.ts"`
- Commits en español.

## Review Focus

1. Descripción larga en media columna (ej. UniFi local) → debe truncar con ellipsis, sin empujar el badge ni el chevron fuera del header. (`min-width: 0` + ellipsis en Task 1; visual en Task 2 Step 6.)
2. Expandir un panel no estira al hermano de la fila → `align-items: start` en la grilla. (Task 2 Step 4; visual Step 6.)
3. Probar con el panel colapsado: el badge del header refleja el resultado igual (estado vive en el padre). Test en Task 2 Step 1.
4. Click en el ojo / tipeo dentro del panel no lo colapsa (están en el contenido, no el header). Verificación manual Task 2 Step 6.
5. Ventana angosta (< 1100px): una columna, para que el header no quede ilegible. Media query en Task 2 Step 4.

---

### Task 1: `IntegrationPanelComponent` + tipo `CardState` compartido

**Files:**
- Create: `frontend/src/app/features/admin/integraciones/integration-card-state.ts`
- Create: `frontend/src/app/features/admin/integraciones/integration-panel/integration-panel.component.{ts,html,scss,spec.ts}`
- Modify: `frontend/src/app/features/admin/integraciones/integraciones.component.ts:10-23` (mover `ConnectionStatus`, `CardState`, `initCard` al nuevo archivo e importarlos)
- Modify: `frontend/src/app/features/admin/admin.module.ts` (declarar componente, importar `MatExpansionModule`)

**Interfaces:**
- Produces `integration-card-state.ts`: `export type ConnectionStatus`, `export interface CardState`, `export const initCard` (idénticos a los actuales).
- Produces `app-integration-panel`:
  - `@Input({ required: true }) code: string` (ej. `'OD'`)
  - `@Input() iconClass: 'odoo' | 'infradoc' | 'vmware' = 'vmware'`
  - `@Input({ required: true }) title: string`
  - `@Input() description = ''`
  - `@Input({ required: true }) state: CardState`
  - `@Input() okLabel = 'Conectado'` (VMware/Veeam pasan `'Guardado'`)
  - `@Output() test = new EventEmitter<void>()`, `@Output() save = new EventEmitter<void>()`
  - `get statusLabel(): string` → `okLabel` | `'Error'` | `'Sin probar'`
  - Template: `<mat-expansion-panel class="integration-panel">` → `<mat-expansion-panel-header>` con `.card-icon.{iconClass}`, `.card-title`, `.card-desc`, `.status-badge` (`.ok/.err/.unk` + `.status-dot`) → `<div class="card-body"><ng-content></ng-content></div>` → `<mat-action-row>` con los dos botones (mismo markup/disabled/spinner que hoy, `(click)` emite `test`/`save`) y `.last-updated` (`dd/MM/yyyy HH:mm` + `· updatedBy`).

- [ ] **Step 1: Crear `integration-card-state.ts`** y que `integraciones.component.ts` lo importe (sin cambio de comportamiento).

- [ ] **Step 2: Spec del panel (falla)** — `integration-panel.component.spec.ts`, TestBed con `NoopAnimationsModule, MatExpansionModule, MatButtonModule, MatProgressSpinnerModule`, host de prueba que proyecta `<span class="projected">x</span>`. Tests:
  - `muestra código, título y descripción en el header` → textos en `.card-icon`, `.card-title`, `.card-desc`.
  - `badge: 'Sin probar' + .unk cuando connectionStatus es unknown`
  - `badge: okLabel + .ok cuando es ok` (probar con `okLabel='Guardado'` → `'Guardado'`)
  - `badge: 'Error' + .err cuando es error`
  - `emite test y save al clickear los botones` (vía `MatButtonHarness` por texto `'Probar conexión'` / `'Guardar'`, panel expandido con `MatExpansionPanelHarness.expand()`)
  - `deshabilita ambos botones cuando testing o saving es true`
  - `muestra última modificación con usuario cuando updatedAt existe` → `'01/09/2026 10:30 · admin@ondra.com.ar'`
  - `proyecta el contenido dentro del panel` → `.card-body .projected` existe
  - `arranca colapsado` → `isExpanded()` false

- [ ] **Step 3: Correr spec** → FAIL (componente no existe).

- [ ] **Step 4: Implementar componente** + declarar en `AdminModule` + `MatExpansionModule` en imports. SCSS: mover desde `integraciones.component.scss` los estilos de `.card-icon`, `.card-title-group/.card-title/.card-desc`, `.status-badge/.status-dot`, `.card-body`, `.last-updated` y botones de acciones. Header: `.card-title-group { flex: 1; min-width: 0 }`, `.card-desc { white-space: nowrap; overflow: hidden; text-overflow: ellipsis }`. Panel vía custom properties en `:host` / `.integration-panel`: `--mat-expansion-container-background-color: var(--card)`, `--mat-expansion-container-shape: var(--radius-lg)`, `--mat-expansion-header-collapsed-state-height` / `expanded-state-height` ≈ 64px, header text color `var(--tx-hi)`, indicator color `var(--tx-lo)`; borde `1px solid var(--border)`, `box-shadow: var(--shadow-card)`. `mat-action-row`: fondo `rgba(0,0,0,0.12)`, borde `var(--border-lo)`, `justify-content: flex-start`, `.last-updated { margin-left: auto }`.

- [ ] **Step 5: Correr spec** → PASS (panel + `integraciones.component.spec.ts` sigue verde).

- [ ] **Step 6: Commit**
  ```
  git add docs/superpowers/specs/2026-12-02-integraciones-accordion-design.md docs/superpowers/plans/2026-12-02-integraciones-accordion.md frontend/src/app/features/admin/integraciones frontend/src/app/features/admin/admin.module.ts
  git commit -m "feat(admin): componente IntegrationPanel con mat-expansion-panel para Integraciones"
  ```

### Task 2: Migrar las 8 integraciones al acordeón

**Files:**
- Modify: `frontend/src/app/features/admin/integraciones/integraciones.component.html` (reescritura)
- Modify: `frontend/src/app/features/admin/integraciones/integraciones.component.scss`
- Modify: `frontend/src/app/features/admin/integraciones/integraciones.component.spec.ts`

**Interfaces:**
- Consumes: `app-integration-panel` (Task 1). Mapa de props por panel:

| Panel | code | iconClass | okLabel | test/save |
|---|---|---|---|---|
| Odoo | OD | odoo | Conectado | testOdoo/saveOdoo |
| InfraDoc | ID | infradoc | Conectado | testInfraDoc/saveInfraDoc |
| VMware ESXi | VM | vmware | **Guardado** | testVmware/saveVmware |
| Veeam Backup & Replication | VB | vmware | **Guardado** | testVeeam/saveVeeam |
| JetBackup | JB | vmware | Conectado | testJetbackup/saveJetbackup |
| Acronis Cyber Protect | AC | vmware | Conectado | testAcronis/saveAcronis |
| UniFi Site Manager | UF | vmware | Conectado | testUnifi/saveUnifi |
| UniFi Network — Servidor local | UL | vmware | Conectado | testUnifiLocal/saveUnifiLocal |

  Títulos y descripciones: copiar literal del HTML actual.

- [ ] **Step 1: Tests nuevos en `integraciones.component.spec.ts` (fallan)** — agregar `MatExpansionModule` al TestBed y declarar `IntegrationPanelComponent`. Usar `TestbedHarnessEnvironment.loader(fixture)` + `MatExpansionPanelHarness`:
  - `renderiza las 8 integraciones como paneles de acordeón` → 8 harnesses.
  - `todos los paneles arrancan colapsados` → todos `isExpanded()` false.
  - `abrir un panel cierra el que estaba abierto` → expand(0), expand(1) → [0] false, [1] true.
  - `VMware muestra 'Guardado' cuando la prueba da ok` → `testVmware()` con ok → `detectChanges` → texto del badge del 3er panel = `'Guardado'`.
  - `el badge de Odoo refleja el test aunque el panel esté colapsado` → `testOdoo()` (ok) sin expandir → `.status-badge.ok` en el 1er panel.

- [ ] **Step 2: Correr spec** → FAIL.

- [ ] **Step 3: Reescribir template** — `.page-header` igual; luego `<mat-accordion class="integrations-grid">` con 8 `<app-integration-panel …>`; dentro de cada uno, el `[formGroup]` + campos actuales **sin cambios** (wrapper `<div [formGroup]="xForm" class="form-body">` con los `.field` / `.field-row` existentes). Eliminar `.card-header` y `.card-actions` del HTML.

- [ ] **Step 4: SCSS** — `.integraciones-page { padding: 28px 32px; max-width: 1500px }` (ya no es grid). `.integrations-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px 24px; align-items: start }` + `@media (max-width: 1100px) { grid-template-columns: 1fr }`. Mantener `.field`, `.field-row`, `.field-label`, `.field-hint`, ajuste del `button[matSuffix]`. Borrar lo movido al panel en Task 1. `.form-body { display: flex; flex-direction: column; gap: 16px }`.

- [ ] **Step 5: Correr spec** → PASS (tests nuevos + todos los existentes).

- [ ] **Step 6: Verificación visual (Leandro, `npm start`)** — checklist: 2 columnas; colapsados muestran icono/nombre/desc/badge/chevron; expandir abre en su lugar a media columna; hermano no se estira; abrir otro cierra el anterior; ojo y tipeo no colapsan; descripción larga trunca; < 1100px una columna; guardar/probar funcionan.

- [ ] **Step 7: Commit**
  ```
  git add frontend/src/app/features/admin/integraciones
  git commit -m "feat(admin): Integraciones como acordeón de 2 columnas, un panel abierto a la vez"
  ```

### Task 3: Docs

- [ ] Revisar `docs/manual-usuario.md` sección Admin → Integraciones: actualizar si describe la grilla/cards (expandir el panel para editar). Proponer cambio al usuario antes de commitear. No aplica update a la cadena de mail (mejora de UX, no automatiza flujo manual).
