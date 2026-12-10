# Control Veeam con fulls automáticos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** El drawer `VEEAM_BACKUP` lee de Veeam los fulls del mes y el último punto por VM, organiza por job, muestra retención, réplicas y control de doc, y cae a modo manual si Veeam no responde.

**Architecture:** `VeeamService` suma una lectura de cobertura (jobs + backups + puntos de restauración) armada por una función pura. Un módulo nuevo `veeam-control` cruza esa cobertura con InfraDoc, el último log de servidores (nombres VMware) y el último log Veeam del cliente (arrastre), calcula estados y faltantes de doc, y lo expone en `GET /tasks/:taskId/veeam-control`. El form Angular se reescribe para renderizar ese DTO y guardar el payload ampliado (compatible hacia atrás).

**Tech Stack:** NestJS · TypeORM · Jest (backend) · Angular 19 + Material · Karma/Jasmine (frontend).

**Spec:** `docs/superpowers/specs/2026-12-10-veeam-auto-fulls-design.md` · Mockup: `docs/mockups/veeam-control-v4.html`

## Global Constraints

- Branch `feature/veeam-auto-fulls` desde `develop`. Commits en español. TDD: test antes que implementación.
- Fulls del mes: **≥2 OK · 1 `warn` "verificar cadena" · 0 `crit` "sin full en el mes"**.
- Último punto: **`crit` si tiene más de 36 h** (`VEEAM_STALE_HOURS = 36`).
- Mes evaluado: mes de `task.scheduledDate`, desde el día 1 00:00 local hasta la lectura.
- Retención: informativa, nunca da color. Jobs deshabilitados: estado `off`, no cuentan. Réplicas: sin fulls.
- Nombres de VM emparejados normalizados: `trim().toUpperCase()`.
- **No** leer ni interpretar `schedule` de los jobs. **No** persistir datos de Veeam/InfraDoc fuera del payload del log.
- `docCheck.missing`: solo claves y nombres de VM (de Veeam/VMware), nunca IPs. Claves: `vm-not-in-infradoc:<vm>`, `vm-not-in-vmware:<vm>`, `veeam-server-not-in-infradoc`.
- Campos nuevos del payload opcionales: logs viejos deben seguir abriéndose.
- Angular: Material en todo control, `appearance="outline"`, sin standalone, `app-card-shell` para cards, `ToastService` para avisos.

## Review Focus

1. **Backup huérfano / VM repetida** (47Street: `47FS` aparece en un backup con `jobId` `0000…` y en su job): debe quedar una sola fila, en su job; los huérfanos se ignoran. → test en Task 2.
2. **Mayúsculas distintas entre fuentes** (`neo_db` en InfraDoc vs `NEO_DB` en Veeam): no debe generar faltante de doc ni VM "fuera de jobs". → test en Task 3.
3. **Veeam con timeout** (5 de 6 VBR dieron timeout desde dev): el endpoint responde 200 con `server.reachable=false` y las VMs de InfraDoc + arrastre, nunca 5xx. → test en Task 4.
4. **Log viejo sin campos nuevos** abierto en solo lectura: el form muestra las VMs con su cobertura y fulls sin romperse. → test en Task 7.
5. **Job nuevo sin puntos y con `includes[].name = null`** (VBR viejo como Sarkany): el job aparece con 0 VMs y sin crash; si trae nombres, VMs con 0 fulls `crit`. → test en Task 2.

---

### Task 1: Branch, script de exploración y doc de la API

**Files:**
- Create: `backend/src/scripts/veeam-explore.ts` (desde `C:\Users\Lea\AppData\Local\Temp\claude\s\009959779049\scratchpad\veeam-explore\veeam-explore2.ts`, usando imports relativos a `src` en vez de rutas absolutas)
- Modify: `backend/package.json` (script `"veeam:explore": "ts-node src/scripts/veeam-explore.ts"`)
- Create: `docs/veeam/api.md`

- [ ] **Step 1:** `git checkout develop && git checkout -b feature/veeam-auto-fulls`
- [ ] **Step 2:** Copiar el script; resolver imports como `odoo-explore.ts`; solo GET; filtro opcional por host como argumento.
- [ ] **Step 3:** Run `cd backend && npm run veeam:explore -- 47street` → Expected: imprime jobs con retención y sin errores de compilación.
- [ ] **Step 4:** Escribir `docs/veeam/api.md`: endpoints usados (`/api/oauth2/token`, `/api/v1/serverInfo`, `/jobs`, `/backups`, `/backupObjects`, `/backupObjects/{id}/restorePoints`, `/sessions`), campos que usa InfraOps, y trampas verificadas: `includes[].name` null en VBR viejo, backups huérfanos `jobId=0000…`, forma de `synthenticFulls` distinta por versión (no se usa), jobs encadenados (`afterThisJob`), resultado de job "Warning" con VM "Success".
- [ ] **Step 5:** Commit `chore(veeam): script veeam:explore y doc de la API de Veeam`.

---

### Task 2: Cobertura de Veeam (lectura + armado puro)

**Files:**
- Create: `backend/src/integrations/veeam/veeam-coverage.ts`
- Create: `backend/src/integrations/veeam/veeam-coverage.spec.ts`
- Modify: `backend/src/integrations/veeam/veeam.service.ts`, `dto/veeam-api.dto.ts`, `veeam.service.spec.ts`

**Interfaces:**
- Produces (en `veeam-coverage.ts`):
```ts
export interface VeeamRetention { type: 'Days' | 'RestorePoints'; quantity: number }
export interface VeeamVmCoverage { name: string; fullsInMonth: number; lastPointAt: string | null }
export interface VeeamJobCoverage {
  id: string; name: string; kind: 'backup' | 'replica'; disabled: boolean;
  retention: VeeamRetention | null; vms: VeeamVmCoverage[];
}
export interface VeeamCoverage { version: string | null; jobs: VeeamJobCoverage[] }
export interface RawObjectPoints { objectName: string; points: { type: string; creationTime: string; backupId: string }[] }
export function buildCoverage(
  jobs: VeeamJobDetail[], backups: { id: string; jobId: string }[], objects: RawObjectPoints[], monthStart: Date,
): VeeamJobCoverage[];
```
- Produces (en `VeeamService`): `getCoverage(host: string, port: number, username: string, password: string, monthStart: Date): Promise<VeeamCoverage>`
- `VeeamJobDetail` (en `veeam-api.dto.ts`) = `VeeamJob` + `virtualMachines?: { includes?: { name: string | null }[] }` + `storage?: { retentionPolicy?: { type: string; quantity: number } }`.

- [ ] **Step 1: Tests de `buildCoverage`** en `veeam-coverage.spec.ts`:
  - `cuenta fulls del mes y toma el último punto por VM`: 1 job, objeto `DC` con puntos Full 2026-12-05, Increment 2026-12-09, Full 2026-11-28 → `fullsInMonth: 1`, `lastPointAt: '2026-12-09…'`.
  - `vincula VM con job por backupId → jobId`.
  - `ignora backups huérfanos (jobId 0000…) y no duplica la VM` (Review Focus 1): `47FS` con puntos en backup huérfano y en el de su job → una sola VM en el job, fulls solo de su backup.
  - `job sin puntos e includes con nombre → VM con 0 fulls y lastPointAt null`.
  - `job sin puntos e includes null → vms vacío` (Review Focus 5).
  - `kind: 'replica' para type VSphereReplica (y cualquier tipo con "Replica"), 'backup' para Backup`.
  - `retention null si storage.retentionPolicy falta`.
  - `job multi-VM: 3 objetos en el mismo backup → 3 VMs`.
- [ ] **Step 2:** Run `cd backend && npx jest src/integrations/veeam/veeam-coverage.spec.ts` → FAIL (módulo inexistente).
- [ ] **Step 3:** Implementar `buildCoverage`. Jobs de tipo distinto de backup/réplica (ej. `ConfigurationBackup`) se descartan.
- [ ] **Step 4:** Run el mismo comando → PASS.
- [ ] **Step 5: Test de `getCoverage`** en `veeam.service.spec.ts` (HttpService mockeado como en los tests existentes): llama `/api/v1/jobs`, `/api/v1/backups`, `/api/v1/backupObjects`, y `/api/v1/backupObjects/{id}/restorePoints` por objeto con `orderColumn: 'CreationTime', orderAsc: false`; pagina restorePoints hasta que el más viejo de la página sea anterior a `monthStart` (o página incompleta); devuelve `version` de `/api/v1/serverInfo` (`buildVersion`, null si falla).
- [ ] **Step 6:** Run `npx jest src/integrations/veeam` → FAIL; implementar `getCoverage` (reusar `authenticate`, `apiHeaders`, `httpsAgent`; restorePoints en paralelo con tope de 5 concurrentes); Run → PASS.
- [ ] **Step 7:** Commit `feat(veeam): lectura de cobertura (fulls del mes y último punto por VM)`.

---

### Task 3: Reglas del control (puras)

**Files:**
- Create: `backend/src/veeam-control/veeam-control.types.ts`, `veeam-control.rules.ts`, `veeam-control.rules.spec.ts`

**Interfaces:**
- Consumes: `VeeamJobCoverage`, `VeeamRetention` (Task 2).
- Produces (`veeam-control.types.ts`):
```ts
export type ControlState = 'ok' | 'warn' | 'crit' | 'off';
export type Coverage = 'job' | 'agent' | 'excluded' | 'no_backup';
export interface ControlVm {
  vmName: string; fullsInMonth: number | null; lastPointAt: string | null;
  inInfradoc: boolean; inVmware: boolean | null; state: ControlState; hint: string | null;
}
export interface ControlJob {
  name: string; kind: 'backup' | 'replica'; disabled: boolean; retention: VeeamRetention | null;
  lastPointAt: string | null; vms: ControlVm[]; state: ControlState;
}
export interface OutsideVm {
  vmName: string; inInfradoc: boolean; inVmware: boolean | null;
  previousCoverage: Exclude<Coverage, 'job'> | null; previousExcludedReason: string | null;
}
export interface VeeamControlDto {
  server: { host: string; port: number; version: string | null; reachable: boolean; error: string | null; infradocAssetId: number | null } | null;
  vmwareAvailable: boolean;
  jobs: ControlJob[];
  outsideVms: OutsideVm[];
  docMissing: string[];
}
export interface PreviousVmChoice { vmName: string; coverage: Coverage; excludedReason: string | null }
```
- Produces (`veeam-control.rules.ts`):
```ts
export const VEEAM_STALE_HOURS = 36;
export function normalizeVmName(name: string): string;
export function vmState(fulls: number, lastPointAt: string | null, now: Date): { state: ControlState; hint: string | null };
export function jobState(job: { disabled: boolean; vms: ControlVm[] }): ControlState;
export function buildControl(input: {
  coverage: VeeamJobCoverage[]; infradocVms: string[]; vmwareVms: string[] | null;
  previous: PreviousVmChoice[]; replicaLastRun: Map<string, string | null>; now: Date;
}): Pick<VeeamControlDto, 'jobs' | 'outsideVms' | 'docMissing' | 'vmwareAvailable'>;
```

- [ ] **Step 1: Tests** en `veeam-control.rules.spec.ts` (`now = 2026-12-28T12:00:00-03:00`):
  - `vmState`: `(2, hace 9h) → ok, hint null` · `(1, hace 9h) → warn, 'verificar cadena'` · `(0, hace 9h) → crit, 'sin full en el mes'` · `(4, hace 37h) → crit, 'último punto hace 1 día'` · `(4, null) → crit, 'sin puntos'`.
  - `jobState`: disabled → `off`; peor de sus VMs (`ok`+`crit` → `crit`); sin VMs y habilitado → `crit`.
  - `buildControl`:
    - réplica: `vms` con `fullsInMonth: null`, `lastPointAt` = `replicaLastRun.get(name)`, estado `crit` solo si >36 h, nunca por fulls.
    - VM de InfraDoc que no está en ningún job de backup → `outsideVms` con `previousCoverage` del arrastre (normalizado).
    - VM de un job deshabilitado que está en InfraDoc → no va a `outsideVms` (sigue en su job, estado `off`).
    - `inInfradoc`/`inVmware` por nombre normalizado; `NEO_DB` vs `neo_db` empareja (Review Focus 2).
    - `vmwareVms = null` → `vmwareAvailable: false`, `inVmware: null`, sin claves `vm-not-in-vmware`.
    - `docMissing`: VM de job de backup no en InfraDoc → `vm-not-in-infradoc:Neoretail`; VM de InfraDoc no en VMware (con V disponible) → `vm-not-in-vmware:FS-2019`; VM de VMware ni en InfraDoc ni en jobs → `vm-not-in-infradoc:APP-NEW` y además en `outsideVms` con `inInfradoc: false`. Se usa el nombre tal como viene de la fuente.
- [ ] **Step 2:** Run `npx jest src/veeam-control/veeam-control.rules.spec.ts` → FAIL.
- [ ] **Step 3:** Implementar. Texto de `hint` para stale: `último punto hace N día(s)` (días = floor(horas/24), mínimo 1).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(veeam-control): reglas de estado, cruce de fuentes y faltantes de doc`.

---

### Task 4: Servicio, endpoint y módulo `veeam-control`

**Files:**
- Create: `backend/src/veeam-control/veeam-control.service.ts`, `.service.spec.ts`, `veeam-control.controller.ts`, `.controller.spec.ts`, `veeam-control.module.ts`
- Modify: `backend/src/app.module.ts`; `backend/src/integrations/infradoc/infradoc-integration.module.ts` (exportar `InfradocAssetsService`); `backend/src/backups/backups.module.ts` (exportar `TypeOrmModule` de `VeeamClientConfig` si hace falta)

**Interfaces:**
- Consumes: `VeeamService.getCoverage`, `VeeamService.getJobStatuses` (existente; `lastRunAt` por `jobId` para réplicas), `buildControl` (Task 3), `InfrastructureService.getClientInfrastructure` (`windowsVMs + domainControllers + linuxVMs`), `InfradocAssetsService.getAssets`, `IntegrationConfigService.getVeeamConfigDecrypted`, repos de `Task`, `MaintenanceLog`, `VeeamClientConfig`.
- Produces: `VeeamControlService.getForTask(taskId: string): Promise<VeeamControlDto>`; endpoint `GET /tasks/:taskId/veeam-control` (`JwtAuthGuard`, roles ADMIN/TL/TECHNICIAN/COORDINATOR).

- [ ] **Step 1: Tests** en `veeam-control.service.spec.ts` (dependencias mockeadas):
  - `arma el control con Veeam OK`: `server.reachable: true`, `version`, `jobs` de `buildControl`.
  - `Veeam con timeout → 200 con reachable false, error con el mensaje, jobs vacío y todas las VMs de InfraDoc en outsideVms con su arrastre` (Review Focus 3). Lo mismo si falla la auth (401).
  - `cliente sin config Veeam habilitada → server null, modo manual`.
  - `host FQDN se resuelve a IP` (mock de `dns.promises.lookup`) y se busca en assets por `interface_ip` → `infradocAssetId`; sin coincidencia → `docMissing` incluye `veeam-server-not-in-infradoc`. Host IP literal no llama a lookup. Lookup falla → se cuenta como no documentado.
  - `nombres VMware del último log SERVER_HOST_MAINTENANCE del cliente` (`esxiHosts[].vmwareCheck.vms.names`, unión de todos los hosts); sin log o sin `names` → `vmwareVms: null`.
  - `arrastre del último log VEEAM_BACKUP del cliente anterior a esta tarea` (`vms[]` con `coverage !== 'job'`).
  - `monthStart` = día 1 del mes de `task.scheduledDate`.
  - Tarea de otro tipo → `BadRequestException`.
- [ ] **Step 2:** Run `npx jest src/veeam-control` → FAIL.
- [ ] **Step 3:** Implementar servicio: Veeam (`getCoverage` + `getJobStatuses` en paralelo) en `try/catch` propio para que su falla no tumbe el resto; logs previos con `logRepository` join `task` filtrando `task.clientId`, `task.type` y `task.scheduledDate < actual`, orden desc, `take: 1`.
- [ ] **Step 4:** Controller test (delegación + roles) → implementar controller y módulo; registrar en `app.module.ts`.
- [ ] **Step 5:** Run `npx jest src/veeam-control src/integrations/veeam` → PASS. Run `npm run build` → sin errores.
- [ ] **Step 6:** Commit `feat(veeam-control): endpoint GET /tasks/:taskId/veeam-control`.

---

### Task 5: Payload ampliado y conteo de doc

**Files:**
- Modify: `backend/src/maintenance-logs/log-item.interface.ts`, `backend/src/maintenance-logs/doc-gap-count.ts`, `doc-gap-count.spec.ts`

**Interfaces:**
- Produces (backend y espejo en frontend, Task 6) — exactamente como la spec, sección "Payload": `VeeamVmEntry` con `jobName?`, `lastPointAt?`, `source?: 'veeam' | 'manual'`, `excludedReason?`, `inInfradoc?`, `inVmware?`; `VeeamJobEntry { name; kind; disabled; retention; vmNames }`; `VeeamBackupPayload` con `jobs?`, `server?: { host; version; reachable; infradocAssetId }`, `docCheck?: { missing: string[] }`.

- [ ] **Step 1: Tests** en `doc-gap-count.spec.ts`: `VEEAM_BACKUP con docCheck.missing de 3 → 3` · `VEEAM_BACKUP sin docCheck → null` (log viejo, no pisa el conteo).
- [ ] **Step 2:** Run `npx jest src/maintenance-logs/doc-gap-count.spec.ts` → FAIL.
- [ ] **Step 3:** Ampliar tipos y agregar rama en `docGapCountOf`.
- [ ] **Step 4:** Run `npx jest src/maintenance-logs` → PASS (incluye `veeam.signals.spec.ts` sin cambios).
- [ ] **Step 5:** Commit `feat(veeam): payload con jobs, servidor y docCheck; cuenta para doc incompleta`.

---

### Task 6: Frontend — modelos y servicio

**Files:**
- Create: `frontend/src/app/core/models/veeam-control.models.ts` (espejo de `veeam-control.types.ts`, con comentario de origen como `nas-doc.models.ts`)
- Create: `frontend/src/app/core/services/veeam-control.service.ts`, `.spec.ts`
- Modify: `frontend/src/app/core/models/maintenance-log.models.ts` (tipos de Task 5)

**Interfaces:**
- Produces: `VeeamControlService.get(taskId: string): Observable<VeeamControlDto>` → `GET ${environment.apiUrl}/tasks/${taskId}/veeam-control`.

- [ ] **Step 1:** Spec con `HttpTestingController`: llama la URL correcta y devuelve el DTO.
- [ ] **Step 2:** Run `cd frontend && npx ng test --watch=false --include=src/app/core/services/veeam-control.service.spec.ts` → FAIL.
- [ ] **Step 3:** Implementar modelos y servicio.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(veeam): modelos y servicio del control Veeam en el frontend`.

---

### Task 7: Frontend — form Veeam v4 y drawer

**Files:**
- Modify: `frontend/src/app/features/technician/task-drawer/veeam-form/veeam-form.component.{ts,html,scss,spec.ts}`
- Modify: `frontend/src/app/features/technician/task-drawer/task-drawer.component.{ts,html}` (cargar `VeeamControlService.get(task.id)` para tareas `VEEAM_BACKUP`, pasar `[control]`)
- Modify: módulo que declara el form si cambian imports Material.

**Interfaces:**
- Consumes: `VeeamControlDto` (Task 6), `VeeamBackupPayload` (Task 5).
- Inputs del form: `@Input() control: VeeamControlDto | null` (null mientras carga o si el endpoint falla → modo manual con `vms`), `@Input() vms` (InfraDoc, se mantiene), `existingPayload`, `readOnly`. Outputs sin cambios (`saved`, `requestSave`, `cancelled`).

Layout según `docs/mockups/veeam-control-v4.html`: card servidor (`app-card-shell`, `crit` si `reachable=false` con pie "Sin datos de Veeam: se carga a mano como hoy"), pills de conteo por estado, filas por job de backup (Job · Fuentes V/B/I · Fulls mes · Último punto · Retención), job multi-VM con sub-filas (expandido si `state !== 'ok'`, cerrado muestra peor fulls y punto más viejo), sección Réplicas, sección VMs fuera de jobs (`mat-select` Agent/Excluida/Sin backup + motivo si Excluida + botonera `mat-button-toggle-group` 0/1/2+ si Agent), card doc incompleta con `docMissing` legible, Observaciones. Retención: `N días` / `N puntos`.

- [ ] **Step 1: Tests** en `veeam-form.component.spec.ts` (reemplazan los actuales que dependan del form viejo; mantener los de modo manual):
  - `renderiza una fila por job de backup con fulls, último punto y retención '14 días'`.
  - `job multi-VM con una VM crit se muestra expandido con 3 sub-filas`; `todo ok → cerrado`.
  - `réplica en su sección sin columna de fulls`.
  - `job deshabilitado con clase de estado off`.
  - `VM fuera de jobs precarga la cobertura del arrastre y pide motivo si es Excluida`.
  - `control con reachable=false → modo manual: todas las VMs de InfraDoc con select de cobertura y botonera de fulls`.
  - `submit con Veeam OK emite payload con vms (coverage 'job', source 'veeam', jobName, lastPointAt), jobs, server y docCheck.missing`.
  - `submit en modo manual emite source 'manual' y sin docCheck`.
  - `readOnly con payload viejo (solo vmName/coverage/fullsInMonth) muestra las VMs sin errores` (Review Focus 4).
- [ ] **Step 2:** Run `npx ng test --watch=false --include=src/app/features/technician/task-drawer/veeam-form/**/*.spec.ts` → FAIL.
- [ ] **Step 3:** Implementar form + wiring del drawer (en solo lectura no se llama al endpoint: se renderiza desde el payload guardado).
- [ ] **Step 4:** Run el mismo comando y luego la suite completa `npx ng test --watch=false` → PASS.
- [ ] **Step 5:** `npm start` y abrir una tarea Veeam de 47Street: verificar visualmente contra el mockup.
- [ ] **Step 6:** Commit `feat(veeam): form del control Veeam por job con fulls automáticos, réplicas y doc`.

---

### Task 8: Documentación

**Files:**
- Modify: `CLAUDE.md` (regla 7: párrafo **Veeam (`VEEAM_BACKUP`)** con el cruce V/B/I, servidor por IP, `docCheck` y la excepción acotada a la regla 3; tabla de integraciones Veeam: "fulls y último punto por VM")
- Modify: `docs/manual-usuario.md` (sección mantenimiento Veeam)
- Modify: `docs/seguimiento-automatizacion.md` (update: carga manual de fulls por VM → leída de Veeam; sin métrica inventada)

- [ ] **Step 1:** Redactar los tres cambios.
- [ ] **Step 2:** Run `cd backend && npx jest` y `cd frontend && npx ng test --watch=false` → todo verde.
- [ ] **Step 3:** Commit `docs(veeam): control Veeam en CLAUDE.md, manual y seguimiento de automatización`.
