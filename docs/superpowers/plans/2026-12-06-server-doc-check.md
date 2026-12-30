# Ficha InfraDoc y prueba de accesos en servidores — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mostrar en el drawer de `SERVER_HOST_MAINTENANCE` qué le falta a la ficha InfraDoc de cada host, probar que sus accesos externos respondan, y marcar la tarea cerrada con "doc incompleta · N" (chip + filtro en `/tasks`).

**Architecture:** Las reglas (clasificación de URLs por puerto, faltantes por tipo de host) son funciones puras en el backend. `ServerDocService` arma la ficha en vivo desde InfraDoc y `AccessProbeService` prueba URLs leídas de InfraDoc (nunca recibidas del cliente). El frontend agrega una card por host, cruza las VMs con el control VMware y guarda en el log solo el resultado del control (`docCheck`). El log setea `tasks.doc_gap_count`, que alimenta chip y filtro.

**Tech Stack:** NestJS · TypeORM/PostgreSQL · Jest · Python (pyVmomi, colector VMware) · Angular + Angular Material · Karma/Jasmine.

**Spec:** `docs/superpowers/specs/2026-12-06-server-doc-check-design.md` · Mockup: `docs/mockups/server-doc-check-v1.html`

## Global Constraints

- Regla 3: no persistir valores de InfraDoc. `docCheck` guarda solo claves de campo, códigos de aviso, puertos, `reachable` y nombres de VM que vienen de ESXi.
- Puertos VMware **344–348**. Puertos BMC **693–699**. Pareja esperada: `bmcPort === vmwarePort + 350`.
- Orden esperado de URLs: `asset_uri` = BMC, `asset_uri_2` = VMware.
- Windows = `asset_os` empieza con "windows" (sin distinguir mayúsculas). Hyper-V = tag `Hyper-V` en `tags[].tag_name` (sin distinguir mayúsculas).
- Prueba de accesos: `GET`, timeout **5000 ms**, certificados autofirmados aceptados, `maxRedirects: 0`, cualquier status HTTP = responde.
- Endpoints con `JwtAuthGuard` (DISPLAY queda bloqueado por defecto). El probe recibe `assetId`, nunca una URL.
- Match de VMs: nombre corto (antes del primer `.`), recortado y en minúsculas, de ambos lados.
- Frontend: solo Angular Material, `appearance="outline"`, sin standalone, sin `::ng-deep`, tokens de `tokens.scss`.
- TDD: el test va antes que la implementación. Commits en español con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Backend: `cd backend && npx jest <pattern>`. Frontend: `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless --include="<glob>"`.

## Review Focus

1. **URLs con path o sin esquema** (`https://1.2.3.4:694/ui`, `1.2.3.4:344`, `host.dominio.com`): el puerto se extrae igual y una URL sin puerto se marca `URL_UNCLASSIFIED` sin romper. Test en Task 2.
2. **Cliente interno ONDRA / hosts `ondraOwnedHosts`**: `server-doc` devuelve `[]` para el cliente interno y excluye los hosts propios, igual que `getClientInfrastructure`. Test en Task 3.
3. **`vm_host` por id o por nombre** (`"723"` o `"host1.kemini"`, distinto case): ambos vinculan la VM. Test en Task 3.
4. **Editar el log después de cerrado** (`PATCH` del log): `doc_gap_count` se recalcula. Un payload sin `docCheck` no pisa el valor con `NULL`. Test en Task 6.
5. **InfraDoc caído al abrir el drawer**: la card muestra error, el resto del form funciona y `buildPayload` omite `docCheck` de ese host. Test en Task 9.

---

### Task 1: Leer interfaces desde `asset_interfaces` y arreglar la IP del BMC

**Files:**
- Modify: `backend/src/integrations/infradoc/infradoc-assets.service.ts`
- Modify: `backend/src/integrations/infradoc/infrastructure.service.ts:125-150,181-196`
- Test: `backend/src/integrations/infradoc/infradoc-assets.service.spec.ts`, `backend/src/integrations/infradoc/infrastructure.service.spec.ts`
- Modify: `docs/infradoc/api.md` (sección 6 y 5 Assets: `asset_interfaces/read.php` en uso)

**Interfaces:**
- Produces:
  ```ts
  export interface RawInfradocInterface {
    interface_id: string; interface_name: string | null; interface_ip: string | null;
    interface_primary: string; // "1" | "0"
  }
  InfradocAssetsService.getInterfaces(assetId: number): Promise<RawInfradocInterface[]>
  ```

- [ ] **Step 1: Write failing tests**
  - `getInterfaces` llama `GET {base}/api/v1/asset_interfaces/read.php` con header `X-API-Key` y `params: { asset_id }`, devuelve `data`. Con `success:"False"` y "No resource" devuelve `[]`.
  - `getClientInfrastructure`: con `getInterfaces` mockeado a `[{interface_name:'vmk0', interface_ip:'192.168.0.104', interface_primary:'1'}, {interface_name:'ILO', interface_ip:'192.168.0.105', interface_primary:'0'}]` → el host sale con `bmcIp: '192.168.0.105'`, `bmcType: 'ILO'`.
  - Interfaz no primaria sin nombre BMC (ej. `"eth1"`) → igual es BMC (`bmcIp` = su IP, `bmcType: null`).
- [ ] **Step 2: Run** `cd backend && npx jest infradoc-assets infrastructure.service` → FAIL.
- [ ] **Step 3: Implement.** `getInterfaces` sigue el mismo patrón de `getAssets`. En `getClientInfrastructure` reemplazar `getAssetInterfaces` por `getInterfaces`. `resolveBmc(interfaces: RawInfradocInterface[])` toma la primera no primaria (`interface_primary !== '1'`), y `bmcType` = su `interface_name` solo si matchea `ilo|idrac|xclarity`. `resolveVmwareUris` pasa a leer `asset_uri/asset_uri_2` de las filas de `getAssets`. Si `getAssetInterfaces` queda sin uso, borrarlo con su test.
- [ ] **Step 4: Run** → PASS (todo `npx jest integrations/infradoc`).
- [ ] **Step 5: Commit** `fix(infradoc): IP del BMC desde asset_interfaces`.

### Task 2: Reglas puras de la ficha

**Files:**
- Create: `backend/src/integrations/infradoc/server-doc/server-doc.rules.ts`
- Create: `backend/src/integrations/infradoc/server-doc/server-doc.types.ts`
- Test: `backend/src/integrations/infradoc/server-doc/server-doc.rules.spec.ts`

**Interfaces:**
- Produces (`server-doc.types.ts`):
  ```ts
  export type DocField = 'make'|'model'|'os'|'serial'|'cpu'|'ram'|'storage'|'purchaseDate'
    |'warrantyExpire'|'primaryIp'|'bmcIp'|'vmwareUrl'|'bmcUrl'|'linkedVms';
  export type DocWarning = 'URL_ORDER'|'BMC_PORT_CONVENTION'|'URL_UNCLASSIFIED'|'VM_NOT_IN_ESXI';
  export type HostKind = 'esxi'|'windows'|'hyperv';
  export interface ClassifiedUrl { url: string; port: number }
  export interface ServerDocDto {
    assetId: number; name: string; kind: HostKind;
    make: string|null; model: string|null; os: string|null; serial: string|null;
    cpu: string|null; ramGb: string|null; storage: string|null;
    purchaseDate: string|null; warrantyExpire: string|null;
    primaryIp: string|null; primaryIfaceName: string|null;
    bmcIp: string|null; bmcType: string|null;
    vmwareUrl: ClassifiedUrl|null; bmcUrl: ClassifiedUrl|null;
    linkedVms: string[]; missing: DocField[]; warnings: DocWarning[]; infradocUrl: string;
  }
  ```
- Produces (`server-doc.rules.ts`):
  ```ts
  parsePort(uri: string): number | null
  classifyUrls(uri1: string|null, uri2: string|null): { vmwareUrl: ClassifiedUrl|null; bmcUrl: ClassifiedUrl|null; warnings: DocWarning[] }
  hostKind(os: string|null, tagNames: string[]): HostKind
  normalizeBmcType(raw: string|null): string|null   // 'iLO' | 'iDRAC' | 'xClarity' | null
  computeMissing(doc: Omit<ServerDocDto,'missing'|'warnings'|'infradocUrl'>): DocField[]
  ```

- [ ] **Step 1: Write failing tests** (tabla con casos reales):
  - `parsePort`: `'https://1.2.3.4:694'`→694 · `'https://1.2.3.4:344/ui'`→344 · `'1.2.3.4:345'`→345 · `'https://host.cliente.com'`→null · `''`→null.
  - `classifyUrls`:
    - `('https://x:694','https://x:344')` → bmc 694, vmware 344, warnings `[]`.
    - `('https://x:344','https://x:694')` → mismos URLs, `['URL_ORDER']`.
    - `('https://x:693','https://x:344')` → `['BMC_PORT_CONVENTION']`.
    - `('https://x:697','https://x:347')` → `[]`.
    - `('https://x:344', null)` → vmware 344, bmc null, `[]`.
    - `(null,'https://x:8006')` → ambos null, `['URL_UNCLASSIFIED']`.
    - `('https://host.com', null)` → `['URL_UNCLASSIFIED']`.
    - `('https://x:693', null)` → `['BMC_PORT_CONVENTION']` (BMC solo con puerto < 694).
  - `hostKind`: `('VMware ESXi 8.0', [])`→esxi · `('Windows server 2016', [])`→windows · `('Windows Server 2019', ['hyper-v'])`→hyperv · `(null, [])`→esxi · `('', ['Hyper-V'])`→esxi (el tag solo aplica a Windows).
  - `normalizeBmcType`: `'ILO'`→`'iLO'` · `'iDRAC Management'`→`'iDRAC'` · `'XClarity'`→`'xClarity'` · `'eth1'`→null.
  - `computeMissing`:
    - esxi todo completo y `linkedVms:['a']` → `[]`.
    - esxi sin cpu/ram/storage/warranty → `['cpu','ram','storage','warrantyExpire']` (orden = orden de `DocField`).
    - windows sin vmwareUrl ni VMs → no incluye `vmwareUrl` ni `linkedVms`.
    - hyperv sin VMs → incluye `linkedVms` y no `vmwareUrl`.
- [ ] **Step 2: Run** `npx jest server-doc.rules` → FAIL.
- [ ] **Step 3: Implement.** `parsePort`: anteponer `https://` si no hay esquema y usar `new URL(...).port`, en `try/catch` → null. `classifyUrls`: cada URL con puerto 344–348 es VMware, con 693–699 es BMC, y cualquier otra no nula suma `URL_UNCLASSIFIED` una sola vez. `URL_ORDER` solo si las dos están clasificadas y la VMware vino en `uri1`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(infradoc): reglas de completitud y clasificación de URLs de servidores`.

### Task 3: `ServerDocService` + `GET /infradoc/clients/:clientId/server-doc`

**Files:**
- Modify: `backend/src/integrations/infradoc/infradoc-assets.service.ts` (`RawInfradocAsset` suma `asset_serial`, `asset_purchase_date`, `asset_warranty_expire`, `asset_client_id`, `tags?: { tag_name: string }[]`)
- Create: `backend/src/integrations/infradoc/server-doc/server-doc.service.ts`
- Modify: `backend/src/integrations/infradoc/infrastructure.controller.ts`, `infradoc-integration.module.ts`
- Test: `backend/src/integrations/infradoc/server-doc/server-doc.service.spec.ts`, `infrastructure.controller.spec.ts`

**Interfaces:**
- Consumes: Task 1 `getInterfaces`, Task 2 rules/types, `ClientsService.findClientMeta`, `TaskConfigService.findOne(SERVER_HOST_MAINTENANCE).ondraOwnedHosts`, `IntegrationConfigService.getInfraDocConfigDecrypted()`.
- Produces: `ServerDocService.getForClient(clientId: string): Promise<ServerDocDto[]>` · endpoint `GET /infradoc/clients/:clientId/server-doc` (`ParseUUIDPipe`).

- [ ] **Step 1: Write failing tests**
  - Cliente inexistente → `NotFoundException`. Cliente `isInternal` → `[]`.
  - Solo assets `asset_type` "server" (case-insensitive) y excluye `ondraOwnedHosts` por nombre.
  - Mapeo: `asset_specs.cpu/ram_gb/storage` (con `ram_gb` numérico → string), `primaryIp` y `primaryIfaceName` desde la interfaz `interface_primary:'1'`, `bmcIp/bmcType` (normalizado) desde la no primaria.
  - `linkedVms`: assets "virtual machine" con `asset_specs.vm_host` igual al `asset_id` del host, o a su `asset_name` sin distinguir mayúsculas → nombres de las VMs.
  - `missing` y `warnings` salen de las reglas. `infradocUrl` = `${base}/agent/asset_details.php?client_id=${asset_client_id}&asset_id=${asset_id}`.
  - `getInterfaces` rechazado para un host → ese host con `primaryIp/bmcIp` null y sin `primaryIp`/`bmcIp` en `missing` (sin datos ≠ faltante). El resto de los hosts sigue normal.
  - Controller: delega en el service con el `clientId`.
- [ ] **Step 2: Run** `npx jest server-doc.service infrastructure.controller` → FAIL.
- [ ] **Step 3: Implement.** Interfaces de cada server con `Promise.allSettled`. Registrar `ServerDocService` en `InfradocIntegrationModule`.
- [ ] **Step 4: Verificar manualmente el formato de `infradocUrl`.** Abrir en ITFlow un asset real y confirmar la ruta (`/agent/asset_details.php?...`). Si difiere, ajustar el test y la implementación.
- [ ] **Step 5: Run** → PASS.
- [ ] **Step 6: Commit** `feat(infradoc): endpoint de ficha de documentación de servidores`.

### Task 4: `AccessProbeService` + `POST /infradoc/assets/:assetId/probe-access`

**Files:**
- Create: `backend/src/integrations/infradoc/server-doc/access-probe.service.ts`
- Modify: `infrastructure.controller.ts`, `infradoc-integration.module.ts`
- Test: `backend/src/integrations/infradoc/server-doc/access-probe.service.spec.ts`, `infrastructure.controller.spec.ts`

**Interfaces:**
- Consumes: `classifyUrls` (Task 2). Para leer el asset: `InfradocAssetsService` con filtro `asset_id` (agregar `getAsset(assetId: number): Promise<RawInfradocAsset | null>` si no existe).
- Produces:
  ```ts
  export interface AccessProbeDto { kind: 'vmware'|'bmc'; port: number; reachable: boolean; ms: number|null;
    error?: 'timeout'|'refused'|'dns'|'tls'|'other' }
  AccessProbeService.probeAsset(assetId: number): Promise<AccessProbeDto[]>
  ```

- [ ] **Step 1: Write failing tests** (mock de `HttpService.get`):
  - Respuesta 200 → `{reachable:true, ms:number}`. 401 y 302 → `reachable:true`.
  - Error `ECONNABORTED` o `ETIMEDOUT` → `timeout` · `ECONNREFUSED` → `refused` · `ENOTFOUND` o `EAI_AGAIN` → `dns` · código que empieza con `ERR_TLS`/`EPROTO`/`CERT_` → `tls` · otro → `other`. Todos con `reachable:false, ms:null`.
  - La request usa `timeout: 5000`, `maxRedirects: 0`, `validateStatus` que acepta todo y un `httpsAgent` con `rejectUnauthorized: false`.
  - URL sin esquema → se pide con `https://`.
  - Solo prueba las URLs clasificadas (VMware/BMC). Asset inexistente → `NotFoundException`.
  - Controller: `ParseIntPipe` en `assetId`.
- [ ] **Step 2: Run** `npx jest access-probe infrastructure.controller` → FAIL.
- [ ] **Step 3: Implement.** Las URLs de un asset se prueban en paralelo y `ms` se mide con `Date.now()`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(infradoc): prueba de accesos externos de servidores`.

### Task 5: Nombres de VMs en el control VMware

**Files:**
- Modify: `backend/collectors/vmware/vmware_health.py:104-143`
- Modify: `backend/src/integrations/vmware/dto/vmware-health-result.dto.ts`, `backend/src/maintenance-logs/log-item.interface.ts` (`vms.names?: string[]`)
- Modify: `frontend/src/app/core/models/maintenance-log.models.ts` (mismo campo)
- Test: `backend/src/integrations/vmware/vmware.service.spec.ts`

**Interfaces:**
- Produces: `VmwareHealthResult.vms.names?: string[]`. Es opcional porque los logs viejos no lo tienen.

- [ ] **Step 1: Write failing test.** `vmware.service.spec`: el JSON del script con `vms.names: ['SQL02','DC01']` llega intacto en el resultado.
- [ ] **Step 2: Run** `npx jest vmware.service` → FAIL si el service mapea campos. Si hace passthrough y ya pasa, dejar el test como guarda y seguir.
- [ ] **Step 3: Implement.** En el loop del colector, juntar `vm.config.name` de cada VM con `config` y agregar `"names": names` a `vms_info`. Tipos en back y front.
- [ ] **Step 4: Verificar** con `python collectors/vmware/vmware_health.py --help` (sin errores de sintaxis) y, si hay acceso, contra un host real.
- [ ] **Step 5: Run** → PASS. **Commit** `feat(vmware): nombres de VMs en el control de host`.

### Task 6: `docCheck` en el payload, `doc_gap_count` y filtro de tareas

**Files:**
- Modify: `backend/src/maintenance-logs/log-item.interface.ts` (`DocCheckEntry`, `ServerHostPayload.docCheck?`)
- Create: `backend/src/maintenance-logs/doc-gap-count.ts`
- Modify: `backend/src/maintenance-logs/maintenance-logs.service.ts` (`create` y `update`)
- Modify: `backend/src/tasks/task.entity.ts`, `backend/src/tasks/dto/filter-tasks.dto.ts`, `backend/src/tasks/tasks.service.ts:75-115`
- Create: `backend/src/migrations/1793200000000-AddDocGapCountToTasks.ts`
- Test: `doc-gap-count.spec.ts`, `maintenance-logs.service.spec.ts`, `tasks.service.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface DocCheckEntry {
    hostId: number; hostName: string; missing: string[]; warnings: string[];
    probes?: { kind: 'vmware'|'bmc'; port: number; reachable: boolean }[]; checkedAt: string;
  }
  docGapCountOf(payload: unknown): number | null   // null si no es SERVER_HOST_MAINTENANCE o no tiene docCheck
  Task.docGapCount: number | null                   // columna doc_gap_count int NULL
  FilterTasksDto.docIncomplete?: boolean            // query ?docIncomplete=true
  ```

- [ ] **Step 1: Write failing tests**
  - `docGapCountOf`: payload de otro tipo → null · server sin `docCheck` → null · `docCheck: []` → 0 · dos hosts con 3 y 2 `missing` → 5.
  - `create` con `docCheck` → `taskRepository.update(taskId, { docGapCount: 5 })`.
  - `update` con payload nuevo → recalcula. `update` con payload sin `docCheck` o solo `notes` → no toca `docGapCount`.
  - `findAll({ docIncomplete: true })` → `where` incluye `docGapCount: MoreThan(0)`.
- [ ] **Step 2: Run** `npx jest doc-gap-count maintenance-logs.service tasks.service` → FAIL.
- [ ] **Step 3: Implement.** Columna `@Column({ name: 'doc_gap_count', type: 'int', nullable: true, default: null })`. Migración con `ALTER TABLE ... ADD COLUMN "doc_gap_count" integer NULL` y su `down`. `docIncomplete` con `@IsOptional() @IsBoolean() @Transform(({ value }) => value === 'true' || value === true)`. Revisar que el filtro `docIncomplete` no se combine con la rama de estados abiertos de `findAll` (aplica a `baseWhere`).
- [ ] **Step 4: Run** → PASS. Correr la migración en la DB local (`cd backend && npm run migration:run`).
- [ ] **Step 5: Commit** `feat(tasks): conteo de faltantes de documentación y filtro doc incompleta`.

### Task 7: Modelos, servicio y util de VMs en el frontend

**Files:**
- Create: `frontend/src/app/core/models/server-doc.models.ts` (espejo de `ServerDocDto`, `AccessProbeDto`, `DocField`, `DocWarning`, `HostKind`)
- Modify: `frontend/src/app/core/models/maintenance-log.models.ts` (`DocCheckEntry`, `ServerHostPayload.docCheck?`)
- Modify: `frontend/src/app/core/models/task.models.ts` (`Task.docGapCount?: number | null`)
- Modify: `frontend/src/app/core/services/infradoc.service.ts`
- Create: `frontend/src/app/features/technician/utils/vm-compare.ts`
- Test: `frontend/src/app/features/technician/utils/vm-compare.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  InfradocService.getServerDoc(clientId: string): Observable<ServerDoc[]>
  InfradocService.probeAccess(assetId: number): Observable<AccessProbe[]>
  shortVmName(name: string): string
  compareVms(linked: string[], esxi: string[]): { undocumented: string[]; notInEsxi: string[] }
  ```

- [ ] **Step 1: Write failing tests** (`vm-compare.spec`, matchers compatibles con jasmine/jest):
  - `shortVmName(' SQL02.cliente.local ')` → `'sql02'`.
  - `compareVms(['sql02','DC01'], ['SQL02.cliente.local','VEEAM-PROXY'])` → `undocumented: ['VEEAM-PROXY']`, `notInEsxi: ['DC01']`. Se devuelven los nombres originales, no los normalizados.
- [ ] **Step 2: Run** `npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/features/technician/utils/vm-compare.spec.ts"` → FAIL.
- [ ] **Step 3: Implement** utils, modelos y los dos métodos del servicio (`GET .../server-doc`, `POST .../probe-access` con body `{}`).
- [ ] **Step 4: Run** → PASS. **Commit** `feat(front): modelos y servicio de ficha InfraDoc`.

### Task 8: `ServerDocCardComponent`

**Files:**
- Create: `frontend/src/app/features/technician/task-drawer/server-host-form/server-doc-card/server-doc-card.component.{ts,html,scss,spec.ts}`
- Modify: `frontend/src/app/features/technician/technician.module.ts` (declarar)

**Interfaces:**
- Consumes: modelos de Task 7, `compareVms`.
- Produces:
  ```ts
  @Input() doc: ServerDoc | null            // modo vivo
  @Input() saved: DocCheckEntry | null      // modo solo lectura
  @Input() esxiVmNames: string[] | null     // null = control VMware no ejecutado
  @Input() probes: AccessProbe[] | null
  @Input() probing = false
  @Input() loadError = false
  @Input() readOnly = false
  @Output() probe = new EventEmitter<void>()
  get entry(): DocCheckEntry | null         // lo que el form guarda; null si loadError o sin doc
  ```
  `entry.missing` = `doc.missing` + `'vm:<nombre>'` por cada VM sin documentar. `entry.warnings` = `doc.warnings` + `'VM_NOT_IN_ESXI'` si `notInEsxi.length > 0`. `probes` lleva `{kind, port, reachable}`.

- [ ] **Step 1: Write failing tests** (`NoopAnimationsModule`, `MatButtonModule`, `MatIconModule`):
  - Con faltantes: header con "doc incompleta · N" (N = `entry.missing.length`), arranca expandida y muestra "falta" por cada campo faltante.
  - Completa: chip "doc completa" y arranca colapsada.
  - `kind:'windows'`: muestra "URL VMware: no aplica" y "no aplica (bare-metal)" en VMs. `kind:'hyperv'`: chip "Hyper-V".
  - `esxiVmNames: null` → "ejecutá el control VMware para comparar". Con nombres → chips de VMs sin documentar.
  - Probe: click en "Probar accesos" emite `probe`. `probes` con `reachable:false` muestra "no responde · revisar NAT". Con `probing` el botón queda deshabilitado.
  - Avisos: `URL_ORDER` → "URLs en orden invertido…", `BMC_PORT_CONVENTION` → "Puerto BMC … fuera de convención".
  - `readOnly` + `saved` → "Solo lectura", chips de lo que faltaba, resultados de accesos guardados y ningún botón.
  - `loadError` → "No se pudo leer InfraDoc" y `entry === null`.
- [ ] **Step 2: Run** `--include="**/server-doc-card/*.spec.ts"` → FAIL.
- [ ] **Step 3: Implement** según el mockup: `mat-stroked-button` para "Probar accesos", `mat-icon-button` para colapsar, link "Abrir en InfraDoc" con `target="_blank" rel="noopener"`, íconos SVG inline stroke y colores por token (`--vmware`, `--bmc`, `--win`, `--warn`, `--crit`, `--ok`). Los textos de faltantes salen de un mapa `DocField → label` dentro del componente.
- [ ] **Step 4: Run** → PASS. **Commit** `feat(front): card de ficha InfraDoc por host`.

### Task 9: Integrar la card en `ServerHostFormComponent`

**Files:**
- Modify: `frontend/src/app/features/technician/task-drawer/server-host-form/server-host-form.component.{ts,html,spec.ts}`

**Interfaces:**
- Consumes: `InfradocService.getServerDoc/probeAccess`, `ServerDocCardComponent`, `vmwareResults` (ya existe, `Map<number, VmwareHealthResult>`).
- Produces: `buildPayload().docCheck: DocCheckEntry[]`, con una entrada por host cuya card tiene `entry` no nulo.

- [ ] **Step 1: Write failing tests** (mock de `InfradocService`, como ya se mockea `VmwareApiService`):
  - Al recibir `task` y no estar `readOnly`, llama `getServerDoc(task.clientId)` una vez y pasa a cada card el doc de su `assetId`.
  - `getServerDoc` con error → todas las cards con `loadError` y `buildPayload()` sin `docCheck` (o `docCheck: []`).
  - Evento `probe` del host 2 → `probeAccess(2)`. Mientras corre, `probing` está en true para ese host. Al terminar, `probes` se setea.
  - `esxiVmNames` del host = `vmwareResults.get(id)?.vms.names ?? null`.
  - `buildPayload()` incluye `docCheck` con `hostId`, `hostName`, `missing` (incluye `vm:` de VMs sin documentar) y `checkedAt` ISO.
  - `readOnly` con `savedPayload.docCheck` → no llama `getServerDoc` y pasa `saved` a cada card.
- [ ] **Step 2: Run** `--include="**/server-host-form/*.spec.ts"` → FAIL.
- [ ] **Step 3: Implement.** La card se renderiza con label "Ficha InfraDoc" arriba de cada host en el `*ngFor` existente. El `entry` se obtiene con `@ViewChildren(ServerDocCardComponent)` o con una función pura compartida. Elegir la función pura: exportar `buildDocCheckEntry(doc, esxiVmNames, probes, hostName): DocCheckEntry` desde `server-doc-card.component.ts`, para que el form y la card usen la misma lógica.
- [ ] **Step 4: Run** → PASS. **Commit** `feat(front): ficha InfraDoc en el mantenimiento de servidores`.

### Task 10: Chip y filtro "doc incompleta" en `/tasks`

**Files:**
- Modify: `frontend/src/app/features/tasks/cycle-table/cycle-table.component.{html,ts,scss,spec.ts}`
- Modify: `frontend/src/app/features/tasks/tasks-unified.component.{ts,spec.ts}` (`filters` línea ~168)
- Modify: `frontend/src/app/core/services/tasks.service.ts` (pasar `docIncomplete`)

**Interfaces:**
- Consumes: `Task.docGapCount`, `FilterTasksDto.docIncomplete` (Task 6).
- Produces: opción del select de Estado con valor `'DOC_INCOMPLETE'`. En `tasks-unified`, ese valor se traduce a `filters.docIncomplete = true` y no se manda `status`.

- [ ] **Step 1: Write failing tests**
  - cycle-table: tarea `DONE` con `docGapCount: 3` → chip "doc incompleta · 3" en la celda de Estado. `PENDING` con `docGapCount: 3` → sin chip. `docGapCount: 0` o `null` → sin chip.
  - cycle-table: el select de Estado tiene la opción "Doc incompleta".
  - tasks-unified: `onStatusFilterChange('DOC_INCOMPLETE')` → la carga usa `{ docIncomplete: true }` sin `status`.
- [ ] **Step 2: Run** `--include="src/app/features/tasks/**/*.spec.ts"` → FAIL.
- [ ] **Step 3: Implement.** El chip usa la clase de badge warn existente.
- [ ] **Step 4: Run** → PASS. **Commit** `feat(tasks): chip y filtro de documentación incompleta`.

### Task 11: Documentación y verificación final

**Files:**
- Modify: `docs/manual-usuario.md` (sección mantenimiento de servidores: ficha, probar accesos, chip y filtro)
- Modify: `CLAUDE.md` (Vistas → `/tasks` filtro doc incompleta. Reglas: convención de puertos y tag Hyper-V. Excepción acotada de `docCheck` a la regla 3)
- Modify: `docs/infradoc/api.md` (tags `Hyper-V`, `asset_specs.vm_host`, campos que usa la ficha)

- [ ] **Step 1:** Escribir los docs.
- [ ] **Step 2: Verificación completa.** `cd backend && npx jest` y `npm run build` · `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless` y `npx ng build`. Todo en verde (comparar contra el baseline de `develop` si aparecen fallos ajenos).
- [ ] **Step 3: Verificación manual** con `npm start`: abrir una tarea de servidores real, revisar la ficha contra InfraDoc, "Probar accesos", cerrar la tarea, ver chip y filtro, y reabrir en solo lectura.
- [ ] **Step 4: Commit** `docs: ficha InfraDoc y prueba de accesos en servidores`.
- [ ] **Step 5:** Proponer a Leandro el update a la cadena de mail "Automatización de operaciones técnicas — seguimiento" (Proceso / Antes vs Ahora / Herramienta / Métrica / Estado).
