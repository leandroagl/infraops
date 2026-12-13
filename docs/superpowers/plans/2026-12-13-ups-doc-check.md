# Identificación + ficha InfraDoc en control de UPS — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada card de `UPS_CONTROL` se identifica (marca · modelo · serie · IP) y muestra su ficha InfraDoc con faltantes, que alimentan `doc_gap_count`.

**Architecture:** Reglas puras en `backend/src/integrations/infradoc/ups-doc/`; `InfrastructureService.getUpsAssets` devuelve el `UpsAsset` ampliado (mismo endpoint). El form arma `docCheck` (solo claves) en el payload y `docGapCountOf` suma los faltantes. Front: subtítulo + badge + ficha colapsable dentro de la misma `app-card-shell`.

**Tech Stack:** NestJS + Jest (backend), Angular 19 + Karma/Jasmine (frontend).

**Spec:** `docs/superpowers/specs/2026-12-13-ups-doc-check-design.md`

## Global Constraints

- Mínimo documentable, en este orden: `make, model, serial, purchaseDate, va, watts, outlets, batteryInstalled, batteryReplace, ip, mac` (11).
- `va`/`watts`/`outlets`: número > 0 (acepta string y coma decimal) vía `parsePositiveNumber` de `nas-doc.rules.ts`; si no, faltante.
- Único aviso: `BATTERY_REPLACE_DUE` = `batteryReplace` cargada y ≤ hoy. No suma al chip.
- `docCheck` guarda solo `assetId`, `name`, claves `missing`, códigos `warnings`, `checkedAt`. Nunca serie, IP ni MAC.
- Cambios aditivos al payload y al DTO: sin migración; logs viejos sin `docCheck` → `docGapCountOf` = `null`.
- Código en inglés, textos UI/commits en español. TDD. Angular Material, sin `::ng-deep`, sin standalone.

## Review Focus

1. `battery_replace` con formato raro ("01/06/2025", "pronto") → sin aviso y sin excepción (no matchea `^\d{4}-\d{2}-\d{2}`). Test en Task 1.
2. `watts: "0"` o `outlets: ""` → faltante, no `0`. Test en Task 2.
3. UPS sin marca/modelo/serie/IP → no se renderiza la línea de subtítulo vacía (`identityLine` = `''`). Test en Task 5.
4. Payload viejo de UPS sin `docCheck` → `docGapCountOf` devuelve `null`, no `0`. Test en Task 3.
5. Validación de generación de tareas (`tasks.service.ts:328` usa `getUpsAssets`) sigue funcionando con el DTO ampliado: el mock de `IntegrationConfigService` en specs que construyan `InfrastructureService`. Verificado por la suite backend completa en Task 3.

---

### Task 1: Reglas puras de la ficha UPS

**Files:**
- Create: `backend/src/integrations/infradoc/ups-doc/ups-doc.types.ts`
- Create: `backend/src/integrations/infradoc/ups-doc/ups-doc.rules.ts`
- Test: `backend/src/integrations/infradoc/ups-doc/ups-doc.rules.spec.ts`

**Interfaces:**
- Produces:
  - `UPS_DOC_FIELDS` (`as const`, orden de Global Constraints), `type UpsDocField`, `type UpsDocWarning = 'BATTERY_REPLACE_DUE'`
  - `interface UpsDocBase { make, model, serial, purchaseDate: string|null; va, watts, outlets: number|null; batteryInstalled, batteryReplace, ip, mac: string|null }`
  - `computeUpsMissing(doc: UpsDocBase): UpsDocField[]`
  - `upsWarnings(batteryReplace: string | null, today: string): UpsDocWarning[]` (`today` = `YYYY-MM-DD`)

- [ ] **Step 1: Tests**
  - `computeUpsMissing` con todo cargado → `[]`.
  - Todo null → `[...UPS_DOC_FIELDS]` (mismo orden).
  - Solo `mac` y `purchaseDate` null → `['purchaseDate', 'mac']`.
  - `upsWarnings('2026-12-13', '2026-12-13')` → `['BATTERY_REPLACE_DUE']`; `'2026-12-12'` → idem; `'2027-01-01'` → `[]`; `null` → `[]`; `'01/06/2025'` → `[]`; `'2025-06-01T00:00:00'` → `['BATTERY_REPLACE_DUE']` (compara los primeros 10 chars).
- [ ] **Step 2:** `cd backend && npx jest ups-doc.rules` → FAIL (módulo no existe).
- [ ] **Step 3:** Implementar. Fecha: si `!/^\d{4}-\d{2}-\d{2}/.test(v)` → `[]`; si no, `v.slice(0,10) <= today`.
- [ ] **Step 4:** `npx jest ups-doc.rules` → PASS.
- [ ] **Step 5:** Commit `feat(ups-doc): reglas de la ficha InfraDoc de UPS`.

### Task 2: `getUpsAssets` devuelve la ficha

**Files:**
- Modify: `backend/src/integrations/infradoc/infrastructure.service.ts:17-80` (interfaz `UpsAsset`, `getUpsAssets`, constructor)
- Test: `backend/src/integrations/infradoc/infrastructure.service.spec.ts:57-190`

**Interfaces:**
- Consumes: Task 1; `parsePositiveNumber` de `nas-doc/nas-doc.rules.ts`; `IntegrationConfigService.getInfraDocConfigDecrypted(): Promise<{ url: string }>`.
- Produces: `UpsAsset = UpsDocBase & { assetId: number; name: string; missing: UpsDocField[]; warnings: UpsDocWarning[]; infradocUrl: string }` (exportada desde el mismo archivo, como hoy).

- [ ] **Step 1: Tests** (en `describe('getUpsAssets')`, agregar `IntegrationConfigService` mock con `getInfraDocConfigDecrypted` → `{ url: 'https://doc.test/' }` en providers):
  - Mapea `asset_make/model/serial/purchase_date`, `interface_ip/mac` y `asset_specs.{va,watts,outlets,battery_installed,battery_replace}` (`outlets: '8'` → `8`, `va: '1500'` → `1500`).
  - `watts: '0'`, `outlets: ''` → `null` y ambos en `missing`.
  - `infradocUrl` = `'https://doc.test/agent/asset.php?client_id=5&asset_id=20'` (`asset_client_id: '5'`).
  - `battery_replace` pasado → `warnings: ['BATTERY_REPLACE_DUE']` (usar `jest.useFakeTimers().setSystemTime(new Date('2026-12-13T12:00:00'))`).
  - Tests existentes siguen pasando; el de `asset_specs: null` ahora también espera `missing` con `va, watts, outlets, batteryInstalled, batteryReplace`.
- [ ] **Step 2:** `npx jest infrastructure.service` → FAIL.
- [ ] **Step 3:** Implementar. Inyectar `IntegrationConfigService`; pedir `baseUrl` después de `getAssets` (solo si hay UPS). Strings con el helper `text` de `nas-doc.service.ts` (moverlo a `ups-doc.rules.ts`/común si hace falta exportarlo). `today` = fecha local `YYYY-MM-DD`. Borrar `specString`/`specNumber` si quedan sin uso. Dedup por `asset_id` queda igual (primera fila).
- [ ] **Step 4:** `npx jest infrastructure` → PASS.
- [ ] **Step 5:** Commit `feat(ups-doc): getUpsAssets devuelve marca, modelo, serie, IP y faltantes`.

### Task 3: `docCheck` en el payload y `doc_gap_count`

**Files:**
- Modify: `backend/src/maintenance-logs/log-item.interface.ts:323-339`
- Modify: `backend/src/maintenance-logs/doc-gap-count.ts`
- Test: `backend/src/maintenance-logs/doc-gap-count.spec.ts`

**Interfaces:**
- Produces: `interface UpsDocCheckEntry { assetId: number; name: string; missing: string[]; warnings: string[]; checkedAt: string }`; `UpsControlPayload.docCheck?: UpsDocCheckEntry[]`.

- [ ] **Step 1: Tests:** `UPS_CONTROL` con `docCheck: [{missing:['mac','serial'], warnings:['BATTERY_REPLACE_DUE']}, {missing:['ip'], warnings:[]}]` → `3`; con `docCheck: []` → `0`; sin `docCheck` → `null`.
- [ ] **Step 2:** `npx jest doc-gap-count` → FAIL.
- [ ] **Step 3:** Rama `UPS_CONTROL` en `docGapCountOf` (suma `missing.length`, warnings no cuentan); actualizar el JSDoc ("servidores, routers, NAS, UPS o Veeam").
- [ ] **Step 4:** `npx jest` (suite backend completa) → PASS. `npx tsc --noEmit -p tsconfig.json` sin errores.
- [ ] **Step 5:** Commit `feat(ups-doc): docCheck de UPS suma a doc_gap_count`.

### Task 4: Modelos front + `docCheck` en el payload del form

**Files:**
- Modify: `frontend/src/app/core/models/infradoc.models.ts:38-44` (`UpsAsset` espejo de Task 2, + `UpsDocField`, `UpsDocWarning`)
- Modify: `frontend/src/app/core/models/maintenance-log.models.ts:346-362` (`UpsDocCheckEntry`, `UpsControlPayload.docCheck?`)
- Modify: `frontend/src/app/features/technician/task-drawer/ups-control-form/ups-control-form.component.ts` (`buildPayload`)
- Test: `.../ups-control-form/ups-control-form.component.spec.ts`

**Interfaces:**
- Consumes: shapes de Tasks 2 y 3.
- Produces: `buildPayload()` incluye `docCheck: UpsDocCheckEntry[]` (una entrada por unit, `checkedAt = new Date().toISOString()`).

- [ ] **Step 1: Tests:** actualizar `UNITS` del spec al shape nuevo (helper `unit(overrides)`); `buildPayload().docCheck` → `[{ assetId: 20, name: 'UPS Rack Principal', missing: [...], warnings: [...], checkedAt: jasmine.any(String) }, …]`; y el JSON del payload no contiene la serie ni la IP de los units (`JSON.stringify(payload.docCheck)` no incluye `'AS1234'` ni `'192.168.1.50'`).
- [ ] **Step 2:** `cd frontend && npx ng test --watch=false --include='**/ups-control-form/**'` → FAIL.
- [ ] **Step 3:** Implementar; arreglar compilación del resto (`task-drawer.component.spec.ts` u otros que armen `UpsAsset`).
- [ ] **Step 4:** Mismo comando → PASS.
- [ ] **Step 5:** Commit `feat(ups-doc): control de UPS guarda docCheck`.

### Task 5: Identificación y ficha en la card

**Files:**
- Modify: `.../ups-control-form/ups-control-form.component.{ts,html,scss}`
- Test: `.../ups-control-form/ups-control-form.component.spec.ts`

**Interfaces:**
- Consumes: Task 4.
- Produces (en el componente): `identityLine(unit: UpsAsset): string` (`make · model · serial · ip`, omite nulos); `docOpen: Set<number>` + `toggleDoc(assetId: number): void`; `UPS_DOC_LABELS: Record<UpsDocField, string>` (Marca, Modelo, N° de serie, Compra, Capacidad (VA), Output (W), Bocas, Batería instalada, Reemplazo de batería, IP, MAC).

- [ ] **Step 1: Tests:**
  - `identityLine` con todo → `'APC · SMT1500 · AS1234 · 192.168.1.50'`; solo modelo e IP → `'SMT1500 · 192.168.1.50'`; nada → `''` y no se renderiza el elemento `[sub]`.
  - Badge `doc · 2` presente cuando `missing.length === 2`; ausente con `missing: []`.
  - Ficha cerrada por defecto (no hay `.ups-doc .kv-grid`); tras `toggleDoc(20)` + `detectChanges` aparece con 11 filas y los faltantes muestran "falta".
  - Con `warnings: ['BATTERY_REPLACE_DUE']` la ficha muestra el callout "Reemplazo de batería vencido".
- [ ] **Step 2:** `npx ng test --watch=false --include='**/ups-control-form/**'` → FAIL.
- [ ] **Step 3:** Implementar:
  - `<span sub class="ups-id">` con `identityLine` (`*ngIf`), mono para serie/IP vía `var(--font-mono)` en toda la línea.
  - Badge `badge--warn` `doc · N` en `[badges]`.
  - Al final del body: `mat-button` "Ficha InfraDoc" con chevron SVG, y bloque `.ups-doc` con `.sec-label`, `<dl class="kv-grid">` (fechas `dd/mm/aaaa`, números en `dd.num`, faltante = `<dd class="missing">falta</dd>` con `var(--warn)`), callout `.dlg-callout--warn` o equivalente de `_drawer-cards.scss` para el aviso, link "Abrir en InfraDoc" (`target="_blank"`).
  - Sin `::ng-deep`; colores solo de tokens.
- [ ] **Step 4:** Mismo comando → PASS; luego suite front completa `npx ng test --watch=false` → PASS; `npx ng build` OK.
- [ ] **Step 5:** Commit `feat(ups-doc): identificación y ficha InfraDoc en las cards de UPS`.

### Task 6: Documentación

**Files:**
- Modify: `CLAUDE.md` (regla 7: párrafo **UPS (`UPS_CONTROL`)**)
- Modify: `docs/infradoc/api.md` (sección "Campos que usa la ficha de UPS")
- Modify: `docs/manual-usuario.md` (sección de control de UPS)

- [ ] **Step 1:** Redactar (español, conciso): mínimo de 11 campos, aviso de reemplazo vencido, identificación en el subtítulo, `docCheck` solo claves (excepción acotada a regla 3), suma a `doc_gap_count`.
- [ ] **Step 2:** Commit `docs: ficha InfraDoc de UPS`.
