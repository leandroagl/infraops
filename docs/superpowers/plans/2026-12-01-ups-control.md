# UPS Control (`UPS_CONTROL`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar el control mensual de UPS: form por asset UPS en el drawer, payload jsonb y señales de desvío configurables que disparan ticket Odoo.

**Architecture:** Espejo del flujo `AV_CONTROL`. Backend: tipo de payload + señales boolean en `deviation-signals.registry` + lectura de assets UPS desde InfraDoc. Frontend: componente `UpsControlFormComponent` (no standalone) ruteado desde el task-drawer, alimentado en vivo por InfraDoc. El form no crea tickets: emite el payload; el motor de desvíos existente evalúa y Admin → Mantenimientos configura qué dispara ticket.

**Tech Stack:** NestJS · TypeORM · Jest (backend) · Angular · Angular Material · Karma/Jasmine (frontend)

**Spec:** `docs/superpowers/specs/2026-12-01-ups-control-design.md`

## Global Constraints

- Payload jsonb, sin tabla por tipo (regla 7). El backend no valida la forma interna (`@IsObject()`).
- Inventario leído en vivo de InfraDoc, sin cachear (regla 3).
- Mantener sincronizado el mirror de tipos: `backend/src/maintenance-logs/log-item.interface.ts` ↔ `frontend/src/app/core/models/maintenance-log.models.ts`.
- Angular Material de punta a punta; `mat-form-field appearance="outline"`; altura global 32px (no override); sin standalone components.
- Coloreo semántico con CSS custom properties + `[ngClass]`, sin `::ng-deep`.
- Señales de desvío `valueType: 'boolean'`; cada `compute` devuelve `null` si ninguna unidad trae el dato.
- Código en inglés; docs y commits en español. TDD obligatorio (test antes que implementación).

## Review Focus

- **Cliente sin assets UPS:** el form muestra estado vacío y no bloquea el cierre de la tarea (cubierto en Task 3).
- **`asset_specs` ausente o vacío:** `batteryInstalled`/`watts`/`va` quedan `null` y el form degrada sin romper (cubierto en Task 2).
- **`commState === 'not_managed'`:** NUNCA cuenta como `anyUpsCommDown` (cubierto en Task 1).
- **Ninguna unidad trae un dato:** la señal correspondiente devuelve `null` y el evaluador no evalúa la regla (cubierto en Task 1).
- **`getAssets` devuelve filas duplicadas por interfaz:** la lectura UPS deduplica por `asset_id` (una UPS = una fila, cubierto en Task 2).

---

### Task 1: Payload de UPS, señales de desvío y descripción de ticket (backend)

**Files:**
- Modify: `backend/src/maintenance-logs/log-item.interface.ts`
- Create: `backend/src/maintenance-logs/deviation-signals/ups.signals.ts`
- Modify: `backend/src/maintenance-logs/deviation-signals/deviation-signals.registry.ts`
- Modify: `backend/src/task-config/task-description-defaults.ts:61`
- Test: `backend/src/maintenance-logs/deviation-signals/ups.signals.spec.ts`

**Interfaces:**
- Produces:
  - `UpsUnitEntry { infradocAssetId: number; name: string; batteryInstalled: string | null; batteryState: 'ok'|'degraded'|'replace'|null; alarmsPresent: boolean | null; alarmsText: string | null; loadState: 'ok'|'overloaded'|null; commState: 'ok'|'down'|'not_managed'|null; notes?: string }`
  - `UpsControlPayload { type: 'UPS_CONTROL'; units: UpsUnitEntry[]; notes?: string }` (agregar al union `MaintenancePayload`)
  - `anyBatteryToReplace(payload): boolean | null`, `anyAlarmPresent(payload): boolean | null`, `anyUpsOverloaded(payload): boolean | null`, `anyUpsCommDown(payload): boolean | null`

- [ ] **Step 1: Write the failing tests** in `ups.signals.spec.ts`

```typescript
// anyBatteryToReplace
it('true si alguna unidad tiene batería a reemplazar', ...) // batteryState 'replace' → true
it('false si todas las unidades reportan batería y ninguna a reemplazar', ...) // 'ok'/'degraded' → false
it('null si ninguna unidad trae batteryState', ...) // todas null → null
// anyAlarmPresent
it('true si alguna unidad tiene alarma', ...) // alarmsPresent true → true
it('null si ninguna unidad trae alarmsPresent', ...)
// anyUpsOverloaded
it('true si alguna unidad está sobrecargada', ...) // loadState 'overloaded' → true
// anyUpsCommDown
it('true si alguna unidad está sin comunicación', ...) // commState 'down' → true
it('not_managed no cuenta como sin comunicación', ...) // solo 'not_managed'/'ok' → false
it('null si ninguna unidad trae commState', ...)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npx jest ups.signals`
Expected: FAIL (módulo no existe)

- [ ] **Step 3: Implementar `ups.signals.ts`**

Espejar `av.signals.ts`: helper `unitsOf(payload)` (array o `[]`), y por señal recolectar los valores no-null de las unidades; si la lista queda vacía devolver `null`, si no `some(cond)`. Para `anyUpsCommDown`, la condición es `commState === 'down'` (jamás `'not_managed'`); una unidad con `commState` presente pero distinto de `down` cuenta como dato cargado.

- [ ] **Step 4: Registrar las señales** en `deviation-signals.registry.ts` bajo `TaskType.UPS_CONTROL`, las 4 con `valueType: 'boolean'` y labels: "Alguna UPS con batería a reemplazar", "Alguna UPS con alarma activa", "Alguna UPS sobrecargada", "Alguna UPS sin comunicación". Reemplazar el placeholder de `TaskType.UPS_CONTROL` en `task-description-defaults.ts` por un texto estilo QNAP/Router (batería, alarmas, carga, comunicación) + `CLOSING_NOTE`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd backend && npx jest ups.signals`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add backend/src/maintenance-logs backend/src/task-config/task-description-defaults.ts
git commit -m "feat(ups-control): payload, señales de desvío y descripción de ticket"
```

---

### Task 2: Lectura de assets UPS desde InfraDoc (backend)

**Files:**
- Modify: `backend/src/integrations/infradoc/infradoc-assets.service.ts:6-19` (agregar `asset_specs` a `RawInfradocAsset`)
- Modify: `backend/src/integrations/infradoc/infrastructure.service.ts`
- Modify: `backend/src/integrations/infradoc/infrastructure.controller.ts`
- Test: `backend/src/integrations/infradoc/infrastructure.service.spec.ts`, `backend/src/integrations/infradoc/infrastructure.controller.spec.ts`

**Interfaces:**
- Consumes: `InfradocAssetsService.getAssets(infradocClientId): Promise<RawInfradocAsset[]>` (ya existe)
- Produces:
  - `UpsAsset { assetId: number; name: string; batteryInstalled: string | null; watts: number | null; va: number | null }`
  - `InfrastructureService.getUpsAssets(clientId: string): Promise<UpsAsset[]>`
  - `GET /infradoc/clients/:clientId/ups-assets` → `UpsAsset[]`

- [ ] **Step 1: Write the failing tests**

```typescript
// infrastructure.service.spec.ts — describe('getUpsAssets')
it('devuelve una entrada por asset tipo ups, deduplicando filas por interfaz', ...)
  // getAssets con 2 filas mismo asset_id type 'UPS' → 1 UpsAsset
it('lee battery_installed/watts/va desde asset_specs', ...)
it('deja batteryInstalled/watts/va en null cuando no hay asset_specs', ...)
it('ignora assets que no son tipo ups', ...)
it('devuelve [] si el cliente no tiene infradocId', ...)
// infrastructure.controller.spec.ts
it('getUpsAssets delega en el service con el clientId', ...)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npx jest infrastructure.service infrastructure.controller`
Expected: FAIL (`getUpsAssets` no existe)

- [ ] **Step 3: Implementar**

Agregar `asset_specs?: Record<string, unknown> | null` a `RawInfradocAsset`. En `infrastructure.service.ts`, `getUpsAssets` espeja `getSecurityLicenses` para el guard de cliente/infradocId y luego filtra `getAssets` por `asset_type.trim().toLowerCase() === 'ups'`, deduplica por `asset_id` (patrón `seen` de `groupAssets`) y mapea a `UpsAsset` leyendo `asset_specs` defensivamente: `battery_installed` string o null, `watts`/`va` número o null (parse defensivo, cualquier otra cosa → null). Exponer el endpoint en `infrastructure.controller.ts` espejando `getSecurityLicenses` (`ParseUUIDPipe`, mismo guard).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npx jest infrastructure.service infrastructure.controller`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/src/integrations/infradoc
git commit -m "feat(ups-control): lectura de assets UPS desde InfraDoc"
```

---

### Task 3: `UpsControlFormComponent` + modelo y servicio frontend

**Files:**
- Modify: `frontend/src/app/core/models/maintenance-log.models.ts` (mirror de `UpsUnitEntry` / `UpsControlPayload`)
- Modify: `frontend/src/app/core/models/infradoc.models.ts` (modelo `UpsAsset`)
- Modify: `frontend/src/app/core/services/infradoc.service.ts` (método `getUpsAssets(clientId)`, junto a `getSecurityLicenses`)
- Create: `frontend/src/app/features/technician/task-drawer/ups-control-form/ups-control-form.component.{ts,html,scss}` (declarar en `frontend/src/app/features/tasks/tasks.module.ts`, donde se declara `AvControlFormComponent`)
- Test: `frontend/src/app/features/technician/task-drawer/ups-control-form/ups-control-form.component.spec.ts`

**Interfaces:**
- Consumes: `UpsAsset[]` (Task 2), `UpsControlPayload` (Task 1 mirror)
- Produces: `UpsControlFormComponent` con `@Input() units: UpsAsset[]`, `@Input() existingPayload?: UpsControlPayload`, `@Input() readOnly`; `@Output() requestComplete/requestSave/requestNotDone`; métodos públicos `submit()`, `save()` (invocados por el drawer vía `@ViewChild`).

- [ ] **Step 1: Write the failing tests** (espejar `av-control-form.component.spec.ts`; `NoopAnimationsModule` + módulos Material del template)

```typescript
it('arma una fila por asset UPS', ...)
it('emite requestComplete con payload { type:"UPS_CONTROL", units }', ...)
it('patchea desde existingPayload casando por infradocAssetId', ...)
it('muestra estado vacío cuando no hay units y no bloquea (no rompe)', ...) // Review Focus
it('deshabilita el form cuando readOnly', ...)
it('muestra battery_installed como referencia de solo lectura', ...)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npx ng test --include='**/ups-control-form.component.spec.ts' --watch=false`
Expected: FAIL (componente no existe)

- [ ] **Step 3: Implementar el componente** (no standalone; declararlo en el módulo que declara `AvControlFormComponent`)

Espejar `av-control-form.component.ts`: `FormArray` de filas (una por unit), `buildPayload()` que arma `UpsControlPayload`, `submit()/save()/submitNotDone()`, `patchFromPayload`, `applyReadOnly`. Controles Material: `mat-select` para `batteryState` (ok/degradada/reemplazar), `alarmsPresent` (sí/no), `loadState` (ok/sobrecargada), `commState` (ok/sin comunicación/N-A); `matInput` para `alarmsText` y notas. Coloreo ok/warn/crit por fila con `[ngClass]` reusando clases `mf-sel--ok/warn/crit`. Mostrar `batteryInstalled`/`watts`·`va` del `UpsAsset` como referencia de solo lectura (degradar si null). Agregar `getUpsAssets(clientId)` al servicio InfraDoc del frontend espejando `getSecurityLicenses`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd frontend && npx ng test --include='**/ups-control-form.component.spec.ts' --watch=false`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/features/technician/task-drawer/ups-control-form frontend/src/app/core/models
git commit -m "feat(ups-control): formulario de control de UPS en el drawer"
```

---

### Task 4: Wiring del drawer y baja del stub

**Files:**
- Modify: `frontend/src/app/features/technician/task-drawer/task-drawer.component.ts`
- Modify: `frontend/src/app/features/technician/task-drawer/task-drawer.component.html:142-187`
- Modify: `frontend/src/app/features/technician/task-drawer/maintenance-form/maintenance-form.component.ts:88-91` (quitar `UPS_CONTROL` de `isUnsupported`)
- Test: `frontend/src/app/features/technician/task-drawer/task-drawer.component.spec.ts:1225` (actualizar el caso "disabled Completar for UPS_CONTROL")

**Interfaces:**
- Consumes: `UpsControlFormComponent` (Task 3), `getUpsAssets` (Task 3)

- [ ] **Step 1: Actualizar/escribir los tests del drawer**

Cambiar el caso `should render disabled "Completar" for UPS_CONTROL` (línea ~1225) por su opuesto: con `UPS_CONTROL` y units cargadas, "Completar" se habilita y se rutea `app-ups-control-form`. Agregar caso: `onRequestComplete` con payload UPS fluye igual que AV. Espejar el setup de AV en el spec.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npx ng test --include='**/task-drawer.component.spec.ts' --watch=false`
Expected: FAIL

- [ ] **Step 3: Implementar el wiring**

En `maintenance-form.component.ts` quitar `UPS_CONTROL` de `isUnsupported` (queda solo `ENDPOINT_INVENTORY`). En el drawer: `@ViewChild(UpsControlFormComponent)`; cargar units en `loadInfrastructure` cuando `type === 'UPS_CONTROL'` (método `loadUpsAssets` espejando `loadSecurityLicenses`); getter `upsPayload` (espejar `avPayload`); invocar `upsControlForm?.submit()`/`.save()` donde hoy se invoca `avControlForm`. En el HTML agregar el bloque `<app-ups-control-form *ngIf="task.type === 'UPS_CONTROL' && infrastructure && !loadingUpsAssets" [units] [existingPayload]="upsPayload" [readOnly] (requestComplete/Save/NotDone)>` y excluir `UPS_CONTROL` del `*ngIf` de `app-maintenance-form` (línea 179).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd frontend && npx ng test --include='**/task-drawer.component.spec.ts' --watch=false`
Expected: PASS

- [ ] **Step 5: Verificar el backend completo y commit**

Run: `cd backend && npx jest maintenance-logs integrations/infradoc task-config`
Expected: PASS

```bash
git add frontend/src/app/features/technician/task-drawer
git commit -m "feat(ups-control): rutear UPS_CONTROL al nuevo form y dar de baja el stub"
```

---

## Notas de cierre

- Al terminar: proponer actualizar `docs/manual-usuario.md` (sección de controles) y sumar el proceso a la cadena de mail de automatización (Proceso / Antes vs Ahora / Herramienta / Métrica / Estado), según `CLAUDE.md`.
- `ENDPOINT_INVENTORY` sigue como `isUnsupported` — fuera de scope.
