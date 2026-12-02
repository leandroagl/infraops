# Rediseño visual de cards UPS y AV — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que las cards de Control UPS y Control Antivirus sigan el lenguaje visual de la card QNAP: franja de acento, reacción warn/crit de toda la card y badge de estado reactivo en el header.

**Architecture:** Dos componentes de form existentes (`ups-control-form`, `av-control-form`). A cada uno se le agrega un getter `cardHealth(i)` + helpers de badge en el `.ts`, el shell reactivo (`transparent` + `border-left` de acento + modificadores `--warn`/`--crit`) en el `.scss`, y el badge de estado + clases en el `.html`. Se agregan dos tokens de acento (`--ups`, `--av`). Sin cambios de payload ni backend.

**Tech Stack:** Angular (sin standalone), Angular Material, SCSS con tokens, Karma/Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-02-ups-av-card-redesign-design.md`

## Global Constraints

- Branch: `feature/ups-av-card-redesign` (crear antes del primer edit de código; branch directo en el repo, sin worktree).
- Angular sin standalone components; Angular Material en todo interactivo; `mat-form-field` `appearance="outline"`; altura global 32px (no sobrescribir).
- Coloreo solo vía CSS custom properties + `ngClass`. Prohibido `::ng-deep`.
- Colores solo desde tokens de `styles/tokens.scss`. Tokens nuevos exactos:
  `--ups: #f5a623` (+ `-bg` rgba 0.12, `-bd` rgba 0.25) y `--av: #d946ef` (+ `-bg` 0.12, `-bd` 0.25).
- TDD: test antes que implementación. Specs con `NoopAnimationsModule` + módulos Material usados (ya presentes en ambos spec files).
- Un archivo a la vez, confirmación entre archivos.
- Idioma: código en inglés, labels y commits en español.
- Comando de test filtrado: `npx ng test --watch=false --browsers=ChromeHeadless --include='<ruta spec>'` desde `frontend/`.

## Review Focus

- **UPS con todos los campos sin cargar** → `cardHealth` debe ser `'ok'` (y el badge mostrar "sin datos" neutral, no verde). Cubierto en Task 1.
- **UPS con varios desvíos a la vez** (p. ej. batería degradada + alarmas sí) → gana `crit`, no `warn`. Cubierto en Task 1.
- **AV sin licencias / sin datos cargados** → `cardHealth` no debe romper (pills en estado neutral → `'ok'`). Cubierto en Task 2.
- **AV licencia por usuario con uso >100%** → sigue el peor de las pills (la pill de uso ya contempla el caso user); `cardHealth` refleja ese estado sin lógica nueva. Cubierto en Task 2.
- **readOnly** → el coloreo y el badge siguen reflejando el estado cargado con el form deshabilitado. Verificación visual en ambas tasks.

---

### Task 1: Card UPS reactiva

**Files:**
- Modify: `frontend/src/styles/tokens.scss` (agregar token `--ups`)
- Modify: `frontend/src/app/features/technician/task-drawer/ups-control-form/ups-control-form.component.ts`
- Modify: `frontend/src/app/features/technician/task-drawer/ups-control-form/ups-control-form.component.html`
- Modify: `frontend/src/app/features/technician/task-drawer/ups-control-form/ups-control-form.component.scss`
- Test: `frontend/src/app/features/technician/task-drawer/ups-control-form/ups-control-form.component.spec.ts`

**Interfaces:**
- Consumes: `UpsAsset[]` (ya en `@Input() units`), `FormArray` `unitRows` (ya existe).
- Produces (nuevos métodos públicos):
  - `cardHealth(i: number): 'ok' | 'warn' | 'crit'`
  - `statusBadgeClass(i: number): string` → `'badge--ok' | 'badge--warn' | 'badge--crit' | 'badge--neutral'`
  - `statusBadgeLabel(i: number): string` → `'OK' | 'Revisar' | 'Crítico' | 'Sin datos'`

- [ ] **Step 1: Escribir los tests de `cardHealth` (fallan)**

En `ups-control-form.component.spec.ts`, bloque `describe('cardHealth', ...)` usando el helper `init` existente y `component.unitRows.at(0).patchValue({...})`:

```typescript
it('crit si la batería está a reemplazar', () => {
  init(component, fixture);
  component.unitRows.at(0).patchValue({ batteryState: 'replace' });
  expect(component.cardHealth(0)).toBe('crit');
});
it('crit si hay alarmas activas', () => {
  init(component, fixture);
  component.unitRows.at(0).patchValue({ alarmsPresent: true });
  expect(component.cardHealth(0)).toBe('crit');
});
it('crit si la carga está sobrecargada', () => {
  init(component, fixture);
  component.unitRows.at(0).patchValue({ loadState: 'overloaded' });
  expect(component.cardHealth(0)).toBe('crit');
});
it('crit si la comunicación está caída', () => {
  init(component, fixture);
  component.unitRows.at(0).patchValue({ commState: 'down' });
  expect(component.cardHealth(0)).toBe('crit');
});
it('warn si la batería está degradada', () => {
  init(component, fixture);
  component.unitRows.at(0).patchValue({ batteryState: 'degraded' });
  expect(component.cardHealth(0)).toBe('warn');
});
it('crit gana sobre warn cuando coexisten', () => {
  init(component, fixture);
  component.unitRows.at(0).patchValue({ batteryState: 'degraded', alarmsPresent: true });
  expect(component.cardHealth(0)).toBe('crit');
});
it('ok cuando no hay desvíos', () => {
  init(component, fixture);
  component.unitRows.at(0).patchValue({ batteryState: 'ok', alarmsPresent: false, loadState: 'ok', commState: 'ok' });
  expect(component.cardHealth(0)).toBe('ok');
});
it('ok (sin datos) con la fila vacía', () => {
  init(component, fixture);
  expect(component.cardHealth(0)).toBe('ok');
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `npx ng test --watch=false --browsers=ChromeHeadless --include='**/ups-control-form.component.spec.ts'`
Expected: FAIL — `component.cardHealth is not a function`.

- [ ] **Step 3: Implementar `cardHealth` + helpers de badge en el `.ts`**

Agregar en `UpsControlFormComponent`:
- `cardHealth(i)`: lee `this.unitRows.at(i).value`; `crit` si `batteryState==='replace' || alarmsPresent===true || loadState==='overloaded' || commState==='down'`; `warn` si `batteryState==='degraded'`; `ok` en el resto.
- `statusBadgeClass(i)` / `statusBadgeLabel(i)`: mapear el resultado de `cardHealth(i)` a clase/label. Para "Sin datos" (todos los controles de la fila en `null`): devolver `badge--neutral` / `'Sin datos'` antes de evaluar salud.

- [ ] **Step 4: Correr y verificar que pasan**

Run: igual que Step 2. Expected: PASS.

- [ ] **Step 5: Shell reactivo + token en el `.scss`**

En `tokens.scss`, bajo "Por tipo de dispositivo":
`--ups: #f5a623;  --ups-bg: rgba(245,166,35,0.12);  --ups-bd: rgba(245,166,35,0.25);`

En `ups-control-form.component.scss`:
- `.ups-unit`: `background: transparent;` + `border-left: 3px solid var(--ups);`, y quitar el header con `border-bottom` plano si estorba la lectura (criterio del implementador).
- Agregar `.ups-unit.is-warn` / `.ups-unit.is-crit` replicando `.qdc--warn`/`.qdc--crit` (borde + franja + `color-mix(... 3%, transparent)`).
- A `mat-form-field.mf-sel--ok/warn/crit` sumar `--mdc-outlined-text-field-outline-color: var(--ok-bd|--warn-bd|--crit-bd)` (como `qdc-sel--*`).

- [ ] **Step 6: Header badge + clases reactivas en el `.html`**

En `ups-control-form.component.html`:
- `.ups-unit` → `[ngClass]="{ 'is-warn': cardHealth(i)==='warn', 'is-crit': cardHealth(i)==='crit' }"`.
- En `.ups-unit-hdr` agregar `<span class="badge" [ngClass]="statusBadgeClass(i)"><span class="dot"></span>{{ statusBadgeLabel(i) }}</span>`; los chips de capacidad/batería quedan como están (neutrales).

- [ ] **Step 7: Verificación visual + specs**

Run specs (Step 2 → PASS). Verificación visual con `npm start`: la card cambia de color al elegir estados; el select cambia borde además de fondo; readOnly conserva color.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/styles/tokens.scss frontend/src/app/features/technician/task-drawer/ups-control-form/
git commit -m "feat(ups-control): card reactiva con franja de acento, badge de estado y selects con borde"
```

---

### Task 2: Card AV reactiva

**Files:**
- Modify: `frontend/src/styles/tokens.scss` (agregar token `--av`)
- Modify: `frontend/src/app/features/technician/task-drawer/av-control-form/av-control-form.component.ts`
- Modify: `frontend/src/app/features/technician/task-drawer/av-control-form/av-control-form.component.html`
- Modify: `frontend/src/app/features/technician/task-drawer/av-control-form/av-control-form.component.scss`
- Test: `frontend/src/app/features/technician/task-drawer/av-control-form/av-control-form.component.spec.ts`

**Interfaces:**
- Consumes: pills ya existentes `usagePill()`, `offlinePill()`, `outdatedPill()` (devuelven `{ text, cls }` con `cls` en `p-ok|p-warn|p-crit|p-neutral`), y por-licencia `usageState(i)` / `countClass(...)`. **Nota:** las pills actuales son agregadas (todas las licencias). Para salud por-card se evalúa la licencia `i`: reutilizar `usageState(i)` (uso), y los conteos `offlineDevices`/`outdatedDevices` de esa fila vía `countClass(...)`.
- Produces:
  - `cardHealth(i: number): 'ok' | 'warn' | 'crit'`
  - `statusBadgeClass(i: number): string`
  - `statusBadgeLabel(i: number): string`

- [ ] **Step 1: Escribir los tests de `cardHealth` (fallan)**

En `av-control-form.component.spec.ts`, usando el helper de init existente y `component.licenseRows.at(0).patchValue({...})`. Confirmar los nombres de helper/fixtures leyendo el spec antes de escribir:

```typescript
it('crit si el uso supera el 100%', () => {
  // seats de la licencia 0 = N; cargar devicesInConsole > N
  component.licenseRows.at(0).patchValue({ devicesInConsole: <seats+1> });
  expect(component.cardHealth(0)).toBe('crit');
});
it('warn si hay equipos sin reportar', () => {
  component.licenseRows.at(0).patchValue({ offlineDevices: 2 });
  expect(component.cardHealth(0)).toBe('warn');
});
it('warn si hay equipos desactualizados', () => {
  component.licenseRows.at(0).patchValue({ outdatedDevices: 1 });
  expect(component.cardHealth(0)).toBe('warn');
});
it('crit gana sobre warn', () => {
  component.licenseRows.at(0).patchValue({ devicesInConsole: <seats+1>, offlineDevices: 2 });
  expect(component.cardHealth(0)).toBe('crit');
});
it('ok sin desvíos', () => {
  component.licenseRows.at(0).patchValue({ devicesInConsole: <~80% de seats>, offlineDevices: 0, outdatedDevices: 0 });
  expect(component.cardHealth(0)).toBe('ok');
});
```

(Reemplazar `<...>` con valores derivados de los `seats` de la fixture de licencias del spec.)

- [ ] **Step 2: Correr y verificar que fallan**

Run: `npx ng test --watch=false --browsers=ChromeHeadless --include='**/av-control-form.component.spec.ts'`
Expected: FAIL — `component.cardHealth is not a function`.

- [ ] **Step 3: Implementar `cardHealth` + helpers en el `.ts`**

`cardHealth(i)` = peor estado entre: `usageState(i)` (mapear `'crit'→crit`, `'warn'→warn`, resto `ok`), `offlineDevices>0 → warn`, `outdatedDevices>0 → warn`. Orden de severidad crit > warn > ok. `statusBadgeClass/Label(i)` mapean el resultado (sin "sin datos" especial salvo que se prefiera; criterio del implementador según cómo se vea con la fila vacía).

- [ ] **Step 4: Correr y verificar que pasan**

Run: igual que Step 2. Expected: PASS.

- [ ] **Step 5: Shell reactivo + token en el `.scss`**

En `tokens.scss`: `--av: #d946ef;  --av-bg: rgba(217,70,239,0.12);  --av-bd: rgba(217,70,239,0.25);`

En `av-control-form.component.scss`, `.av-lic`: `background: transparent;` + `border-left: 3px solid var(--av);` + `.av-lic.is-warn`/`.av-lic.is-crit` replicando el patrón `.qdc--warn`/`.qdc--crit`.

- [ ] **Step 6: Header badge + clases reactivas en el `.html`**

`.av-lic` → `[ngClass]="{ 'is-warn': cardHealth(i)==='warn', 'is-crit': cardHealth(i)==='crit' }"`. En `.av-lic-hdr` agregar el badge de estado (`statusBadgeClass(i)` + `statusBadgeLabel(i)`), manteniendo los chips de tipo/vencimiento.

- [ ] **Step 7: Verificación visual + specs**

Specs PASS. Visual con `npm start`: la card de licencia reacciona al cargar desvíos; resumen (pills) y card quedan coherentes.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/styles/tokens.scss frontend/src/app/features/technician/task-drawer/av-control-form/
git commit -m "feat(av-control): card reactiva con franja de acento y badge de estado por licencia"
```

---

## Notas de cierre

- Al terminar ambas tasks: correr los dos spec files juntos y confirmar que no se sumaron fallos nuevos (los 111 fallos pre-existentes de HttpClient en specs ajenos no cuentan).
- Candidato a update de la cadena de mail del stakeholder solo si se considera mejora de flujo; acá es refinamiento visual, así que **no** corresponde proponerlo.
