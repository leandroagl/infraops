# Ficha InfraDoc en mantenimiento QNAP — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ficha InfraDoc en vivo por NAS en el drawer de `QNAP_MAINTENANCE` (faltantes, error, aviso, probar acceso) y form mensual que toma bahías/discos/útil/RAID de InfraDoc.

**Architecture:** Igual que `server-doc`: reglas puras + servicio en `backend/src/integrations/infradoc/nas-doc/`, endpoints en `InfrastructureController`, probe en `AccessProbeService`. Front: `NasDocCardComponent` sobre `shared/doc-card-shell`, `QnapDeviceCardComponent` recibe el storage fijo del padre, `QnapFormComponent` carga la ficha y arma `docCheck`.

**Tech Stack:** NestJS + Jest · Angular 19 + Angular Material + Karma/Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-06-nas-doc-check-design.md` · Mockup: `docs/mockups/nas-doc-check-v1.html`

## Global Constraints

- Branch `feature/nas-doc-check` (ya creado). Commits en español, con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- TDD: test primero en cada task. Backend `cd backend && npx jest <ruta>`; frontend `cd frontend && npx ng test --watch=false --include=<ruta>`.
- Rango de puertos NAS **808–809** en una sola constante `NAS_PORTS = { min: 808, max: 809 }`.
- Mínimo de 14 campos, en este orden: `make, model, serial, os, purchaseDate, driveBays, drives, usableTb, raid, ports, ip, mac, network, url`.
- Detección de NAS: `asset_type` (trim, lower) `=== 'nas'` **o** `asset_make` (trim, lower) `=== 'qnap'` (mismo criterio que `infrastructure.service.ts:218`).
- `docCheck` nunca guarda IPs, MAC, URL, serie ni valores de specs. Excepción acotada: `diskCount`/`totalSpaceGB` del `QNAPSection` (foto del control, los usan las señales de desvío).
- Angular: sin standalone, solo Material, `mat-form-field appearance="outline"` sin tocar alturas, sin `::ng-deep`.
- No llamar a `load()` para reflejar cambios conocidos (regla de reactividad del CLAUDE.md).

## Review Focus

1. **Decimal con coma** (`usable_tb: "10,9"`): se lee como 10.9, no como faltante → test en Task 1.
2. **NAS cargado como Server con marca QNAP**: aparece en la ficha y el probe lo acepta → tests en Task 2 y Task 3.
3. **Borrador guardado en modo manual y ahora InfraDoc tiene el dato**: manda la ficha en vivo, el respaldo se oculta y el payload sale con `storageSource: 'infradoc'` → test en Task 7.
4. **InfraDoc caído**: Completar funciona, form en modo respaldo, payload sin `docCheck` → test en Task 7.
5. **Espacio usado en GB contra útil en TB**: el % convierte (1 TB = 1024 GB, como `qnap.signals.ts`) → test en Task 6.

---

### Task 1: Reglas puras y tipos `nas-doc`

**Files:**
- Create: `backend/src/integrations/infradoc/nas-doc/nas-doc.types.ts`
- Create: `backend/src/integrations/infradoc/nas-doc/nas-doc.rules.ts`
- Test: `backend/src/integrations/infradoc/nas-doc/nas-doc.rules.spec.ts`

**Interfaces:**
- Produces:
  - `NAS_DOC_FIELDS` (const array, orden de Global Constraints), `type NasDocField`
  - `type NasDocError = 'DRIVES_EXCEED_BAYS'`, `type NasDocWarning = 'URL_PORT_CONVENTION'`
  - `NAS_PORTS = { min: 808, max: 809 }`
  - `interface NasDocDto` exactamente como en el spec (`driveBays/drives/ports: number | null`, `usableTb: number | null`, `networkName: string | null`, `missing`, `errors`, `warnings`, `infradocUrl`)
  - `parsePositiveNumber(v: unknown): number | null`
  - `isNasAsset(a: { asset_type: string; asset_make: string | null }): boolean`
  - `computeNasMissing(doc: Omit<NasDocDto, 'missing' | 'errors' | 'warnings' | 'infradocUrl'>): NasDocField[]`
  - `nasErrors(doc): NasDocError[]`, `nasWarnings(url: string | null): NasDocWarning[]`

- [ ] **Step 1: Tests**
  - `parsePositiveNumber`: `4 → 4`, `"4" → 4`, `" 10.9 " → 10.9`, `"10,9" → 10.9`, `"0" → null`, `"-1" → null`, `"abc" → null`, `"" → null`, `null → null`.
  - `isNasAsset`: `{type:'NAS'}` true · `{type:'Server', make:' Qnap '}` true · `{type:'Server', make:'Dell'}` false.
  - `computeNasMissing`: doc completo → `[]`; doc todo null → los 14 en orden de `NAS_DOC_FIELDS`; `networkName: null` → incluye `'network'`.
  - `nasErrors`: drives 4 / bays 2 → `['DRIVES_EXCEED_BAYS']`; 4/4 → `[]`; drives null → `[]`.
  - `nasWarnings`: `'https://x.ddns.net:808'` → `[]`; `'x.ddns.net:809'` → `[]`; `':807'`, `':810'`, `':8080'`, `'https://x.ddns.net'` (sin puerto) → `['URL_PORT_CONVENTION']`; `null` → `[]`.
- [ ] **Step 2:** `npx jest src/integrations/infradoc/nas-doc/nas-doc.rules.spec.ts` → FAIL (módulo no existe).
- [ ] **Step 3: Implementar.** `nasWarnings` reusa `parsePort` de `server-doc/server-doc.rules.ts`. `parsePositiveNumber` reemplaza `,` por `.` antes de `Number()`.
- [ ] **Step 4:** mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(nas-doc): reglas de la ficha InfraDoc de NAS`.

### Task 2: `NasDocService` + `GET /infradoc/clients/:clientId/nas-doc`

**Files:**
- Create: `backend/src/integrations/infradoc/nas-doc/nas-doc.service.ts`
- Test: `backend/src/integrations/infradoc/nas-doc/nas-doc.service.spec.ts`
- Modify: `backend/src/integrations/infradoc/infradoc-integration.module.ts` (provider), `infrastructure.controller.ts` (+ su spec)
- Modify: `backend/src/integrations/infradoc/infradoc-assets.service.ts` → agregar `interface_mac?: string | null` y `interface_network_id?: string | null` a `RawInfradocAsset`

**Interfaces:**
- Consumes: Task 1; `ClientsService.findClientMeta`, `InfradocAssetsService.getAssets/getNetworks`, `IntegrationConfigService.getInfraDocConfigDecrypted` (mismo patrón que `ServerDocService.getForClient`).
- Produces: `NasDocService.getForClient(clientId: string): Promise<NasDocDto[]>`; endpoint `GET infradoc/clients/:clientId/nas-doc` (mismo decorador/roles que `server-doc`).

- [ ] **Step 1: Tests del servicio**
  - cliente inexistente → `NotFoundException`; `isInternal` → `[]`.
  - filtra con `isNasAsset`: un `NAS`, un `Server` marca `QNAP` y un `Server` Dell → 2 entradas.
  - mapea `asset_specs` (`drive_bays:"4"`, `drives:"4"`, `usable_tb:"10,9"`, `raid:"RAID 5"`, `ports:"2"`) → `driveBays 4, drives 4, usableTb 10.9, raid 'RAID 5', ports 2`.
  - `interface_network_id: "12"` + red 12 llamada `LAN` → `networkName 'LAN'`; `"0"` o vacío → `null` y `'network'` en `missing`; id que no está en la lista → `null`.
  - `getNetworks` rechaza → no tira error; `networkName` null y `'network'` **no** cuenta en `missing` (no se sabe).
  - `infradocUrl` = `${base}/agent/asset.php?client_id=X&asset_id=Y`.
- [ ] **Step 2:** `npx jest src/integrations/infradoc/nas-doc` → FAIL.
- [ ] **Step 3: Implementar** el servicio (getAssets + getNetworks en paralelo, networks con `Promise.allSettled`), el provider y el endpoint. Test del controller: delega en `nasDocService.getForClient`.
- [ ] **Step 4:** `npx jest src/integrations/infradoc` → PASS.
- [ ] **Step 5: Commit** `feat(nas-doc): endpoint de ficha InfraDoc de NAS por cliente`.

### Task 3: `probeNasAsset` + `POST /infradoc/assets/:assetId/probe-nas-access`

**Files:**
- Modify: `backend/src/integrations/infradoc/server-doc/access-probe.service.ts` (+ spec), `infrastructure.controller.ts` (+ spec)

**Interfaces:**
- Produces: `interface NasProbeDto { assetId: number; port: number | null; reachable: boolean; ms: number | null; error?: ProbeError }` y `AccessProbeService.probeNasAsset(assetId: number): Promise<NasProbeDto>`. (Se aparta del spec, que decía `AccessProbeDto`: ese DTO tiene `kind: 'vmware'|'bmc'` y no aplica.)

- [ ] **Step 1: Tests**
  - asset inexistente → `NotFoundException`.
  - asset `Server` Dell → `BadRequestException`; asset sin `asset_uri` → `BadRequestException`.
  - `Server` marca `QNAP` con `asset_uri: 'nas.ddns.net:808'` → GET a `https://nas.ddns.net:808`, `{ assetId, port: 808, reachable: true, ms: number }`.
  - GET falla con `ECONNABORTED` → `reachable: false, error: 'timeout'`.
- [ ] **Step 2:** `npx jest src/integrations/infradoc/server-doc/access-probe.service.spec.ts` → FAIL.
- [ ] **Step 3: Implementar** con `isNasAsset`, `withScheme`, `parsePort` y el `timedGet` existente. Endpoint con `@HttpCode(200)` y `ParseIntPipe`, comentario "solo el id" como los otros.
- [ ] **Step 4:** `npx jest src/integrations/infradoc` → PASS.
- [ ] **Step 5: Commit** `feat(nas-doc): probar acceso de NAS por assetId`.

### Task 4: Payload backend + `docGapCountOf`

**Files:**
- Modify: `backend/src/maintenance-logs/log-item.interface.ts`, `backend/src/maintenance-logs/doc-gap-count.ts`
- Test: `backend/src/maintenance-logs/doc-gap-count.spec.ts`

**Interfaces:**
- Produces:
  - `QNAPSection.storageSource?: 'infradoc' | 'manual'`
  - `interface NasDocCheckEntry { assetId: number; hostName: string; missing: string[]; errors: string[]; warnings: string[]; probe?: { port: number | null; reachable: boolean }; checkedAt: string }`
  - `QnapPayload.docCheck?: NasDocCheckEntry[]`

- [ ] **Step 1: Tests** — `QNAP_MAINTENANCE` con 2 entradas (`missing` 2 + `errors` 1, y `missing` 0) → `3`; sin `docCheck` → `null`; `docCheck: []` → `0`.
- [ ] **Step 2:** `npx jest src/maintenance-logs/doc-gap-count.spec.ts` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4:** `npx jest src/maintenance-logs` → PASS (incluye `qnap.signals` sin cambios).
- [ ] **Step 5: Commit** `feat(nas-doc): docCheck de QNAP en el payload y en doc_gap_count`.

### Task 5: Modelos y servicio del frontend + `NasDocCardComponent`

**Files:**
- Create: `frontend/src/app/core/models/nas-doc.models.ts` (espejo de `NasDocDto` → `NasDoc`, `NasProbeDto` → `NasProbe`, `NasDocField`)
- Modify: `frontend/src/app/core/models/maintenance-log.models.ts` (espejo de Task 4), `frontend/src/app/core/services/infradoc.service.ts` (+ spec)
- Create: `frontend/src/app/features/technician/task-drawer/qnap-form/nas-doc-card/nas-doc-card.component.{ts,html,scss,spec.ts}`
- Modify: `frontend/src/app/features/tasks/tasks.module.ts` (declarar)

**Interfaces:**
- Produces:
  - `InfradocService.getNasDoc(clientId: string): Observable<NasDoc[]>`, `probeNasAccess(assetId: number): Observable<NasProbe>`
  - `buildNasDocCheckEntry(doc: NasDoc, probe: NasProbe | null, checkedAt: string): NasDocCheckEntry` (exportada desde el `.ts` del componente, como `buildDocCheckEntry` de server-doc-card)
  - Componente `app-nas-doc-card`: `@Input() doc: NasDoc | null`, `saved: NasDocCheckEntry | null`, `hostName: string`, `probe: NasProbe | null`, `probing: boolean`, `loadError: boolean`, `readOnly: boolean`; `@Output() probeRequested = new EventEmitter<void>()`

- [ ] **Step 1: Tests**
  - `buildNasDocCheckEntry`: copia `missing/errors/warnings`, `hostName = doc.name`; con probe → `probe: { port, reachable }` sin `ms`.
  - Card (Testing Library / TestBed con `NoopAnimationsModule` y módulos Material del template):
    - doc con 3 faltantes → chip "doc incompleta · 3" y expandida; doc completo → colapsada.
    - `DRIVES_EXCEED_BAYS` → texto "4 discos en 2 bahías"; suma al chip.
    - `URL_PORT_CONVENTION` con URL `:8080` → aviso "Puerto 8080 fuera de convención (NAS: 808–809)"; no suma.
    - sin `url` → botón "Probar acceso" deshabilitado; click con URL → emite `probeRequested`.
    - `readOnly` + `saved` → "Solo lectura", chips con etiquetas (`purchaseDate → 'Compra'`, `mac → 'MAC'`, `network → 'Red vinculada'`, `DRIVES_EXCEED_BAYS → 'Discos > bahías'`) y ":808 responde".
    - `loadError` → "No se pudo leer InfraDoc".
- [ ] **Step 2:** `npx ng test --watch=false --include=src/app/features/technician/task-drawer/qnap-form/nas-doc-card` → FAIL.
- [ ] **Step 3: Implementar.** Template y filas según el mockup (Equipo / Storage / Red / Acceso), reusando el patrón de `server-doc-card` (`kv` template, `_doc-card-body.scss`). Subtítulo: marca modelo · SO, con "falta" en rojo.
- [ ] **Step 4:** mismo comando + `--include=src/app/core/services/infradoc.service.spec.ts` → PASS.
- [ ] **Step 5: Commit** `feat(nas-doc): ficha InfraDoc de NAS en el drawer`.

### Task 6: `QnapDeviceCardComponent` con storage fijo

**Files:**
- Modify: `frontend/src/app/features/technician/task-drawer/qnap-form/qnap-device-card/qnap-device-card.component.{ts,html,scss,spec.ts}` (y `.stories.ts` para que compile)

**Interfaces:**
- Produces: `export interface FixedStorage { driveBays: number | null; drives: number; usableTb: number; raid: string | null }` y `@Input() fixedStorage: FixedStorage | null = null`. `null` = modo respaldo (campos manuales de hoy).

- [ ] **Step 1: Tests**
  - con `fixedStorage {4,4,10.9,'RAID 5'}`: bloque fijo con "Bahías 4 · Discos 4 · Útil 10.9 TB · RAID RAID 5"; no se renderizan "Cantidad de discos" ni "Espacio total"; `diskSlotOptions` = Disk 1…4.
  - `usedSpaceGB 8.4` + unidad TB → `spaceRatio` ≈ 77.06; `usedSpaceGB 5580` + unidad GB → ≈ 50 (5580 / (10.9·1024)).
  - badge: `raidStatus 'degraded'` → "RAID 5: Degradado"; `raid null` → "RAID: Degradado".
  - `fixedStorage null`: se ven "Cantidad de discos" y "Espacio útil" (antes "Espacio total") + aviso "Sin discos ni capacidad en InfraDoc: cargalos a mano este mes y completá la ficha."; % igual que hoy.
- [ ] **Step 2:** `npx ng test --watch=false --include=src/app/features/technician/task-drawer/qnap-form/qnap-device-card` → FAIL.
- [ ] **Step 3: Implementar.** El aviso de respaldo solo cuando `!readOnly`.
- [ ] **Step 4:** mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(qnap): el control mensual toma discos y capacidad de InfraDoc`.

### Task 7: `QnapFormComponent`: carga de ficha, gating y payload

**Files:**
- Modify: `frontend/src/app/features/technician/task-drawer/qnap-form/qnap-form.component.{ts,html,spec.ts}`

**Interfaces:**
- Consumes: Tasks 5 y 6.
- Produces: comportamiento; sin API nueva.

- [ ] **Step 1: Tests** (InfradocService mockeado)
  - al recibir `infrastructure` sin `readOnly` → llama `getNasDoc(task.clientId)` una vez por tarea; en `readOnly` no la llama.
  - `fixedStorageFor(i)`: doc con `drives` y `usableTb` → `FixedStorage`; doc sin `usableTb` → `null`; `readOnly` con `saved.storageSource === 'infradoc'` → `{ driveBays: null, drives: saved.diskCount, usableTb: saved.totalSpaceGB, raid: null }`; log viejo sin `storageSource` → `null`.
  - `submit()` mientras `docLoading` → no emite.
  - payload con doc: `diskCount 4`, `totalSpaceGB 10.9`, `totalSpaceUnit 'TB'`, `storageSource 'infradoc'`, `docCheck` con una entrada por NAS con doc (match por `assetId`), incluido el probe si se probó.
  - **Review Focus 3:** borrador `storageSource 'manual'` + doc con datos → payload `'infradoc'` con valores de InfraDoc.
  - **Review Focus 4:** `getNasDoc` falla → `submit()` emite, payload sin `docCheck`, `storageSource 'manual'` con valores de los controles.
  - `onProbe(assetId)` guarda el resultado en `probes` sin recargar la ficha.
- [ ] **Step 2:** `npx ng test --watch=false --include=src/app/features/technician/task-drawer/qnap-form/qnap-form.component.spec.ts` → FAIL.
- [ ] **Step 3: Implementar** con el patrón de `router-form` (`docLoadedForTask`, `docLoading`, `docLoadError`, `Map<number, NasDoc>`, `Map<number, NasProbe>`). Template: por cada NAS, `app-nas-doc-card` y abajo `app-qnap-device-card`, con labels "Ficha InfraDoc" / "Control mensual" como el mockup. Solo lectura: la ficha usa el `docCheck` guardado.
- [ ] **Step 4:** `npx ng test --watch=false --include=src/app/features/technician/task-drawer/qnap-form` → PASS.
- [ ] **Step 5: Commit** `feat(qnap): drawer con ficha InfraDoc y docCheck al cerrar`.

### Task 8: Textos, docs y verificación final

**Files:**
- Modify: `backend/src/task-config/task-description-defaults.ts` (QNAP: sumar "revisar la ficha InfraDoc del NAS y completar lo que falte"), su spec si compara el texto
- Modify: `docs/manual-usuario.md` (sección mantenimiento QNAP), `docs/infradoc/api.md` ("Campos que usa la ficha de NAS": specs, `interface_mac`, `interface_network_id`, URL en puertos 808–809), `CLAUDE.md` (regla 7: párrafo NAS)

- [ ] **Step 1:** editar textos y docs.
- [ ] **Step 2:** `cd backend && npx jest` → todo verde; `cd backend && npx tsc --noEmit -p tsconfig.json` → sin errores.
- [ ] **Step 3:** `cd frontend && npx ng test --watch=false` → todo verde; `npx ng build` → OK.
- [ ] **Step 4: Commit** `docs(nas-doc): manual, API de InfraDoc y CLAUDE.md`.
