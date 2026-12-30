# Form de mantenimiento Windows confiable — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que `WINDOWS_DOMAIN_MAINTENANCE` solo se complete con cada servidor y DC controlado, o con motivo de por qué no.

**Architecture:** El payload jsonb suma estados nulos y "no se pudo controlar"; los DC entran en `windows.servers`. La lógica pura
(parseo de JSON, asignación de snapshots, faltantes) va a un util compartido por el form y la card de DC. Los campos por equipo son un componente único usado por ambos.

**Tech Stack:** NestJS 12 + Jest · Angular 22 + Material + Karma/Jasmine

**Spec:** `docs/superpowers/specs/2026-12-27-windows-form-control-design.md`

## Global Constraints

- Branch `feature/windows-form-control` desde `develop`. Se prueba en el branch, se mergea a develop y entra en el merge a main de diciembre (decisión de Leandro).
- TDD. Código en inglés, textos y commits en español. Sin standalone components, sin `any`, sin controles HTML nativos.
- `mat-form-field` con `appearance="outline"`, sin fijar altura. Avisos por `ToastService`. Sin `::ng-deep`.
- Sin migración: el payload es jsonb.
- Backend: `cd backend && npm test -- <filtro>`. Frontend: `cd frontend && npm test -- --watch=false --include='<glob>'`.
- Textos exactos: `Sin controlar` · `No se pudo controlar` · `Motivo` · `JSON inválido` · `Este equipo no es un controlador de dominio`.

## Review Focus

1. JSON pegado con BOM o saltos de línea (salida de PowerShell) → se acepta (Task 2).
2. Motivo con solo espacios → cuenta como faltante (Task 2).
3. Marcar "No se pudo controlar" con updates ya cargado → se guarda `null`, no el valor anterior (Task 4).
4. Cliente que solo tiene DC, sin otros servidores → se controla y completa bien (Task 4).
5. Tarea en solo lectura con log viejo → se ve sin errores y sin pedir datos (Task 5).

---

### Task 1: Payload y señales de desvío (backend)

**Files:**
- Modify: `backend/src/maintenance-logs/log-item.interface.ts` (`DcHealthSnapshot`, `WindowsServerEntry`)
- Modify: `backend/src/maintenance-logs/deviation-signals/windows.signals.ts`, `deviation-signals.registry.ts`
- Test: `windows.signals.spec.ts`, `deviation-signals.registry.spec.ts` (misma carpeta)

**Interfaces — Produces:**

```typescript
export interface WindowsServerEntry {
  serverId: number;
  serverName: string;
  isDc?: boolean;
  updates: 'ok' | 'pending' | 'failed' | null;        // null = sin controlar
  restartScript: 'ok' | 'error' | 'no_task' | null;
  notChecked?: boolean;
  notCheckedReason?: string;
  notes?: string;
}
// DcHealthSnapshot suma: assetId?: number;
export function anyServerNotChecked(payload: WindowsDomainPayload): boolean;
```

- [ ] **Step 1: Tests que fallan**

```typescript
const uncheckedServer = { serverId: 5, serverName: 'SRV-05', updates: null, restartScript: null };
const notCheckedServer = { ...uncheckedServer, notChecked: true, notCheckedReason: 'apagado' };
const withServers = (...servers: WindowsServerEntry[]): WindowsDomainPayload =>
  ({ ...basePayload, windows: { ...basePayload.windows, servers } });

it('updates sin controlar (null) no cuenta como pendiente', () => {
  expect(anyServerWithPendingUpdates(withServers(uncheckedServer))).toBe(false);
});
it('updates pendientes en un DC cuentan', () => {
  expect(anyServerWithPendingUpdates(withServers({ ...pendingServer, isDc: true }))).toBe(true);
});
it('anyServerNotChecked: true solo con notChecked', () => {
  expect(anyServerNotChecked(withServers(okServer, notCheckedServer))).toBe(true);
  expect(anyServerNotChecked(withServers(okServer, uncheckedServer))).toBe(false);
});
```

En el registry spec, agregar `'anyServerNotChecked'` al final de las keys esperadas de Windows.

- [ ] **Step 2:** `npm test -- deviation-signals` → FAIL (`anyServerNotChecked` no existe)
- [ ] **Step 3:** Implementar. `anyServerWithPendingUpdates` pasa a contar solo `pending` y `failed`. Registrar la señal: key
  `anyServerNotChecked`, label `Algún servidor o DC que no se pudo controlar`, `valueType: 'boolean'`, última del grupo.
- [ ] **Step 4:** `npm test -- deviation` y `npm test -- maintenance-logs` → PASS; `npm run build` sin errores
- [ ] **Step 5:** Commit `feat(maintenance-logs): señal de servidores Windows sin controlar`

---

### Task 2: Util de control Windows (frontend)

**Files:**
- Modify: `frontend/src/app/core/models/maintenance-log.models.ts` (mismos campos que Task 1)
- Create: `frontend/src/app/features/technician/task-drawer/maintenance-form/windows-control.util.ts`
- Test: `windows-control.util.spec.ts` (misma carpeta)

**Interfaces — Produces:**

```typescript
export interface WindowsControlValue {
  updates: WindowsServerEntry['updates'];
  restartScript: WindowsServerEntry['restartScript'];
  notChecked: boolean;
  notCheckedReason: string;
}
export function parseDcSnapshot(raw: string): { snapshot: DcHealthSnapshot | null; error: string | null };
export function findDcSnapshot(snapshots: DcHealthSnapshot[], dcs: InfraAsset[], index: number): DcHealthSnapshot | null;
export function isControlComplete(value: WindowsControlValue): boolean;   // no mira el JSON del DC
```

- [ ] **Step 1: Tests que fallan**

```typescript
describe('parseDcSnapshot', () => {
  it('vacío: sin snapshot y sin error', () => expect(parseDcSnapshot('  ')).toEqual({ snapshot: null, error: null }));
  it('acepta BOM y saltos de línea', () =>
    expect(parseDcSnapshot('﻿\r\n{"is_dc":true,"dc_name":"DC01"}\r\n').snapshot?.dc_name).toBe('DC01'));
  for (const raw of ['{mal', 'null', '[]', '"x"', '{}']) {
    it(`JSON inválido: ${raw}`, () => expect(parseDcSnapshot(raw)).toEqual({ snapshot: null, error: 'JSON inválido' }));
  }
  it('is_dc false', () => expect(parseDcSnapshot('{"is_dc":false}'))
    .toEqual({ snapshot: null, error: 'Este equipo no es un controlador de dominio' }));
});

describe('findDcSnapshot', () => {   // dcs: DC01 (assetId 5), DC02 (assetId 6)
  it('por assetId aunque el orden no coincida', () =>
    expect(findDcSnapshot([snap({ assetId: 6, dc_name: 'X' })], dcs, 1)?.dc_name).toBe('X'));
  it('solo se guardó el segundo: el primero queda vacío', () =>
    expect(findDcSnapshot([snap({ assetId: 6 })], dcs, 0)).toBeNull());
  it('log viejo: por dc_name, sin mayúsculas ni sufijo de dominio', () =>
    expect(findDcSnapshot([snap({ dc_name: 'dc02.contoso.local' })], dcs, 1)).not.toBeNull());
  it('log viejo sin coincidencia de nombre: por posición si hay igual cantidad', () =>
    expect(findDcSnapshot([snap({ dc_name: 'A' }), snap({ dc_name: 'B' })], dcs, 1)?.dc_name).toBe('B'));
  it('log viejo sin coincidencia y distinta cantidad: null', () =>
    expect(findDcSnapshot([snap({ dc_name: 'A' })], dcs, 0)).toBeNull());
});

describe('isControlComplete', () => {
  const v = { updates: 'ok', restartScript: 'ok', notChecked: false, notCheckedReason: '' } as WindowsControlValue;
  it('ambos campos cargados', () => expect(isControlComplete(v)).toBe(true));
  it('falta uno', () => expect(isControlComplete({ ...v, updates: null })).toBe(false));
  it('no se pudo, con motivo', () =>
    expect(isControlComplete({ updates: null, restartScript: null, notChecked: true, notCheckedReason: 'apagado' })).toBe(true));
  it('no se pudo, motivo en blanco', () =>
    expect(isControlComplete({ ...v, notChecked: true, notCheckedReason: '   ' })).toBe(false));
});
```

- [ ] **Step 2:** correr con `--include='**/windows-control.util.spec.ts'` → FAIL
- [ ] **Step 3:** Implementar. La posición solo se usa si ningún snapshot tiene `assetId` ni coincide por nombre con algún DC.
- [ ] **Step 4:** PASS
- [ ] **Step 5:** Commit `feat(tasks): reglas de control de servidores Windows`

---

### Task 3: Componente de campos por equipo

**Files:**
- Create: `frontend/src/app/features/technician/task-drawer/maintenance-form/windows-control-fields/windows-control-fields.component.{ts,html,scss,spec.ts}`
- Modify: el módulo que declara `DcHealthCardComponent`

**Interfaces:**
- Consumes: `isControlComplete` (Task 2)
- Produces: `<app-windows-control-fields [group]="FormGroup" [showMissing]="boolean">`; el grupo tiene los controles
  `updates`, `restartScript`, `notChecked`, `notCheckedReason`

Los dos `mat-select` se mueven desde `maintenance-form.component.html` (mismas opciones y colores), con primera opción
`[value]="null"` = `Sin controlar`. `selectClass` se muda acá; sus tests, también.

- [ ] **Step 1: Tests que fallan** (host con `FormGroup` real)
  - valores `null` → ambos selects muestran `Sin controlar`
  - `notChecked: true` → no hay `mat-select` y hay un input con label `Motivo`
  - desmarcar → vuelven los selects con el valor previo
  - `showMissing` con grupo incompleto → existe `.wcf--missing`; completo → no existe
- [ ] **Step 2:** correr con `--include='**/windows-control-fields*.spec.ts'` → FAIL
- [ ] **Step 3:** Implementar con `mat-checkbox`, `mat-select` y `matInput`
- [ ] **Step 4:** PASS
- [ ] **Step 5:** Commit `feat(tasks): campos de control por servidor Windows`

---

### Task 4: Form — payload, carga y bloqueo

**Files:**
- Modify: `maintenance-form.component.{ts,html,scss}` · Test: `maintenance-form.component.spec.ts`

**Interfaces:**
- Consumes: Task 2 y Task 3, `ToastService.warn(message)`
- Produces: `submitAttempted: boolean`; `get missingNames(): string[]`; `summaryUnchecked: number`;
  `serverRowState(i): 'ok' | 'warn' | 'crit' | 'na'`; cada grupo de `domainControllers` = los 4 controles + `rawJson`

- [ ] **Step 1: Tests que fallan**
  - servidor nuevo: `updates` y `restartScript` en `null`, `serverRowState(0)` = `'na'`
  - `notChecked` → `serverRowState` = `'warn'`
  - `buildPayload()` incluye el DC en `windows.servers` con `isDc: true` y su `assetId` como `serverId`
  - `notChecked` con `updates: 'ok'` previo → payload con `updates: null`, `restartScript: null` y motivo sin espacios sobrantes
  - DC con JSON válido → `domainControllers[0].assetId` = 5; con `is_dc: false` → `domainControllers` vacío
  - reabrir con snapshot solo del segundo DC → `rawJson` del primero vacío, el del segundo cargado y sin `assetId` en el texto
  - log guardado sin `restartScript` → `null` (reemplaza al test "usa ok como default")
  - `submit()` incompleto: no emite, `submitAttempted` = true, toast `Falta controlar: 47DC, DC01`
  - DC con updates cargados pero sin JSON → figura en `missingNames`; con `notChecked` y motivo → no figura
  - solo DC, todo cargado → `submit()` emite
  - sin servidores ni DC → no emite, toast `InfraDoc no devolvió servidores Windows para este cliente`
  - `save()` incompleto → emite; con JSON inválido en DC01 → además toast `El JSON de DC01 no es válido y no se guardó`
  - `SITE_VISIT` con `windowsVMs` → no muestra la lista de servidores y `submit()` emite

  Actualizar los tests que asumían `ok` por defecto y el que verifica que el constructor solo recibe `FormBuilder`.
- [ ] **Step 2:** correr con `--include='**/maintenance-form.component.spec.ts'` → FAIL
- [ ] **Step 3:** Implementar. `hasServers` y `hasDomainControllers` se muestran solo con `isServerType`. Agregar el pill `Sin controlar`
  y el estilo `st-na` (gris, `var(--tx-lo)`). El bloqueo aplica solo a `isServerType`.
- [ ] **Step 4:** PASS, y también `--include='**/task-drawer/**/*.spec.ts'`
- [ ] **Step 5:** Commit `feat(tasks): el mantenimiento Windows no se completa sin controlar cada equipo`

---

### Task 5: Card de DC

**Files:**
- Modify: `dc-health-card/dc-health-card.component.{ts,html}`, `maintenance-form.component.html` · Test: `dc-health-card.component.spec.ts`

**Interfaces:**
- Consumes: `parseDcSnapshot`, `<app-windows-control-fields>`, `submitAttempted`
- Produces: `@Input() showMissing = false`

- [ ] **Step 1: Tests que fallan**
  - muestra `app-windows-control-fields`; con `notChecked` se ocultan el textarea y el snapshot
  - `cardState`: `notChecked` → `warn` · sin JSON o sin updates → `info` · `updates: 'failed'` con snapshot sano → `crit` ·
    `updates: 'pending'` → `warn` · todo bien → `ok`
  - `showMissing` sin JSON → texto `Falta el JSON de este DC`
  - `dc_name` distinto del nombre en InfraDoc → aviso `El JSON es de DC02` (no bloquea; compara como `findDcSnapshot`)
  - solo lectura con log viejo (sin updates) → muestra el snapshot, no muestra `Falta el JSON`
- [ ] **Step 2:** correr con `--include='**/dc-health-card*.spec.ts'` → FAIL
- [ ] **Step 3:** Implementar; `tryParse` usa `parseDcSnapshot`
- [ ] **Step 4:** PASS
- [ ] **Step 5:** Commit `feat(tasks): updates y reinicio en controladores de dominio`

---

### Task 6: Manual y verificación final

**Files:**
- Modify: `frontend/src/assets/docs/21-tipo-dominio.md`

- [ ] **Step 1:** Reescribir la página: qué se carga por servidor y por DC, qué significan `Sin controlar` y
  `No se pudo controlar`, qué bloquea el cierre, y qué muestra el JSON (replicación, DNS, SYSVOL). Sacar servicios NTDS/NETLOGON y disco.
- [ ] **Step 2:** Suites completas y builds de backend y frontend → todo en verde
- [ ] **Step 3:** Commit `docs(manual): control de dominio Windows`
- [ ] **Step 4:** Prueba manual (Leandro, Odoo de prueba): completar sin tocar nada → bloquea y nombra equipos · guardar a medias y reabrir ·
  marcar uno "No se pudo controlar" con la regla activada en Admin → ticket sugerido · cerrar
