# Router Doc Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ficha InfraDoc de routers (con par HA MikroTik), ficha de redes del cliente por sede y checklist de red en el drawer de `ROUTER_MAINTENANCE`, sumando al chip "doc incompleta · N".

**Architecture:** Mismo patrón que `server-doc`: reglas puras en el backend (`router-doc/`), un servicio que lee InfraDoc en vivo y arma un DTO, un probe por `assetId` (sin SSRF). El frontend arma el `docCheck` (claves + etiquetas) y el checklist, y lo guarda en el payload jsonb; `docGapCountOf` setea `doc_gap_count`.

**Tech Stack:** NestJS + Jest (backend) · Angular 19 + Angular Material + Karma/Jasmine (frontend).

**Spec:** `docs/superpowers/specs/2026-12-06-router-doc-check-design.md` · Mockup: `docs/mockups/router-doc-check-v1.html`

## Global Constraints

- Branch `feature/router-doc-check` (ya creado). Commits en español, terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- TDD obligatorio: test primero, verlo fallar, implementar.
- Código en inglés; textos de UI en español.
- Regla 3: no persistir valores técnicos de InfraDoc (IPs, CIDR, firmware, URLs). Sí se guardan claves, códigos y etiquetas con nombres (red, sede, router, asset).
- El probe recibe solo `assetId`, nunca una URL.
- Angular: sin standalone, todo interactivo con Material (`mat-button-toggle-group`, `mat-stroked-button`, `mat-icon-button`, `mat-form-field appearance="outline"`), sin `::ng-deep`, sin altura custom en `mat-form-field`.
- Colores solo de tokens existentes (`--ok`, `--warn`, `--crit`, `--accent`, `--tx-*`); el violeta HA usa `--purple`.
- Backend tests: `cd backend && npx jest <path>`. Frontend tests: `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless --include="<glob>"`.
- Un archivo de producción nuevo por paso; los tests van junto.

## Review Focus

1. **DHCP con formatos raros** (`"192.168.1.6 - 192.168.1.254"`, `".100-.200"`, vacío, basura): no debe romper la ficha; lo que no parsea se ignora en `DHCP_OUTSIDE` (no cuenta como error). → test en Task 1.
2. **Cliente sin routers pero con tarea abierta vieja / InfraDoc caído**: el form debe seguir permitiendo checklist y cierre, sin `docCheck`. → test en Task 12.
3. **Router listado en `infrastructure.routers` que no está en `routerDoc`** (archivado entre lecturas, o error parcial): el checklist se muestra igual, sin ficha. → test en Task 12.
4. **Par HA incompleto** (solo `HA Master` tagueado): no se muestran controles de par; aparece faltante `haPeer`. → tests en Task 2 y Task 12.
5. **Tarea cerrada con log legado** (sin `checks`, sin `docCheck`): se ve en solo lectura sin errores y sin chip. → test en Task 12.

---

## File Structure

Backend (`backend/src/`):
- `integrations/infradoc/router-doc/router-doc.types.ts` — tipos DTO y raw de redes/locations.
- `integrations/infradoc/router-doc/network-doc.rules.ts` (+ spec) — reglas puras de redes.
- `integrations/infradoc/router-doc/router-doc.rules.ts` (+ spec) — reglas puras de routers y HA.
- `integrations/infradoc/router-doc/router-doc.service.ts` (+ spec) — arma `RouterDocDto`.
- `integrations/infradoc/server-doc/access-probe.service.ts` — suma `probeRouterAsset`.
- `integrations/infradoc/infradoc-assets.service.ts` — suma `getNetworks`, `getLocations`, campos raw.
- `integrations/infradoc/infrastructure.controller.ts`, `infradoc-integration.module.ts` — endpoints/provider.
- `maintenance-logs/log-item.interface.ts`, `maintenance-logs/doc-gap-count.ts` — payload y conteo.
- `task-config/task-description-defaults.ts` — texto.

Frontend (`frontend/src/app/`):
- `core/models/router-doc.models.ts`, `core/models/maintenance-log.models.ts`, `core/services/infradoc.service.ts`.
- `shared/components/doc-card-shell/` — cáscara común de ficha (extraída de `server-doc-card`).
- `features/technician/task-drawer/router-form/router-doc-check.ts` (+ spec) — arma `docCheck`.
- `features/technician/task-drawer/router-form/router-checklist.constants.ts` — opciones y "dónde mirar".
- `.../router-form/network-doc-card/` — ficha de redes.
- `.../router-form/router-doc-card/` — ficha de router suelto o par HA.
- `.../router-form/ha-pair-checks/` — controles del par.
- `.../router-form/router-device-card/` — checklist por router (reescrito).
- `.../router-form/router-form.component.*` — integración.

---

### Task 1: Reglas de redes (backend, puras)

**Files:**
- Create: `backend/src/integrations/infradoc/router-doc/router-doc.types.ts`
- Create: `backend/src/integrations/infradoc/router-doc/network-doc.rules.ts`
- Test: `backend/src/integrations/infradoc/router-doc/network-doc.rules.spec.ts`

**Interfaces:**
- Produces (types, en `router-doc.types.ts`):
  ```ts
  export interface RawInfradocNetwork {
    network_id: string; network_name: string; network_type: string | null; network: string | null;
    network_vlan: string | null; network_subnet: string | null; network_gateway: string | null;
    network_dhcp_range: string | null; network_primary_dns: string | null;
    network_location_id: string | null; network_client_id: string; network_archived_at?: string | null;
  }
  export interface RawInfradocLocation { location_id: string; location_name: string; }
  export interface DocItem { key: string; label: string; }               // faltante o error, ya etiquetado
  export interface NetworkFinding extends DocItem {
    code: NetworkFindingCode; locationId: number | null; networkIds?: number[]; ip?: string; assetNames?: string[];
  }
  export type NetworkFindingCode = 'MASK_MISMATCH' | 'GATEWAY_OUTSIDE' | 'DHCP_OUTSIDE' | 'CIDR_INVALID'
    | 'NET_OVERLAP' | 'IP_DUPLICATE' | 'LAN_NO_DHCP' | 'RANGE_REPEATED_OTHER_SITE';
  export interface NetworkRow { id: number; name: string; type: string; cidr: string; vlan: string | null;
    subnet: string | null; gateway: string | null; dhcpRange: string | null; dns: string | null; gatewayIsRouter: boolean; }
  export interface NetworkSiteDoc { locationId: number | null; locationName: string; networks: NetworkRow[]; }
  export interface NetworkFindings { sites: NetworkSiteDoc[]; missing: DocItem[]; errors: NetworkFinding[]; warnings: NetworkFinding[]; }
  export interface AssetIp { name: string; type: string; ip: string | null; locationId: number | null; }
  ```
- Produces (functions, en `network-doc.rules.ts`):
  - `parseCidr(cidr: string | null): { start: number; end: number; prefix: number } | null`
  - `maskOf(prefix: number): string` — ej. `22 → '255.255.252.0'`
  - `ipToNum(ip: string): number | null`
  - `parseDhcpRange(range: string | null): [number, number] | null` — acepta `a-b` y `a - b` con IPs completas; cualquier otra forma → `null`
  - `computeNetworkFindings(input: { networks: RawInfradocNetwork[]; locations: RawInfradocLocation[]; assets: AssetIp[]; routerIps: string[]; hasModem: boolean }): NetworkFindings`

Reglas (copiadas del spec, sección "Ficha de redes"):
- Red de usuarios = `network_type` en `LAN | Guest | Wireless | Voice` (exacto, case-insensitive). `LAN_NO_DHCP` solo `LAN`.
- Sede: `location_id` vacío o `'0'` = sin sede. Si `locations.length <= 1`, lo sin sede se trata como la única sede (o como un grupo único si hay 0). Si `locations.length >= 2`, cada red sin sede suma faltante `net:<id>:location` y queda fuera de `NET_OVERLAP`; assets sin sede quedan fuera de `IP_DUPLICATE`; en `sites` van en un grupo `locationId: null, locationName: 'Sin sede'`.
- Claves y etiquetas:

| Item | key | label |
|---|---|---|
| faltante gateway | `net:<id>:gateway` | `<red> · gateway` |
| faltante dns | `net:<id>:dns` | `<red> · DNS` |
| faltante sede | `net:<id>:location` | `<red> · sede` |
| faltante WAN | `wan` | `WAN / Modem-ONT` |
| MASK_MISMATCH | `MASK_MISMATCH:net:<id>` | `<red> · máscara ≠ CIDR` |
| GATEWAY_OUTSIDE | `GATEWAY_OUTSIDE:net:<id>` | `<red> · gateway fuera de la red` |
| DHCP_OUTSIDE | `DHCP_OUTSIDE:net:<id>` | `<red> · DHCP fuera de la red` |
| CIDR_INVALID | `CIDR_INVALID:net:<id>` | `<red> · CIDR inválido` |
| NET_OVERLAP | `NET_OVERLAP:net:<a>-<b>` (a<b) | `Superpuestas · <redA> / <redB>` |
| IP_DUPLICATE | `IP_DUPLICATE:loc:<locId\|0>:<n>` (n = 1.. por sede, en orden de IP) | `IP repetida · <sede> · <assetA> / <assetB>` |

- `wan` falta si no hay red tipo `WAN` y `hasModem === false`.
- `IP_DUPLICATE`: assets con misma `ip` y misma sede (≥2), 1 hallazgo por IP; `ip` y `assetNames` van en el finding (solo vivo), no en key/label salvo nombres.
- `RANGE_REPEATED_OTHER_SITE`: mismo `network` exacto en sedes distintas (1 por par), es warning.
- `CIDR_INVALID` → se saltean máscara/gateway/DHCP/overlap de esa red.
- `gatewayIsRouter` = `routerIps` incluye el gateway.
- Orden de `sites`: por nombre de sede, "Sin sede" al final.

- [ ] **Step 1: Write the failing tests** (`network-doc.rules.spec.ts`), con un helper `net(id, overrides)`:
  - `parseCidr('192.168.0.0/22')` → `{ prefix: 22, start: ipToNum('192.168.0.0'), end: ipToNum('192.168.3.255') }`; `parseCidr('foo')` → `null`.
  - `maskOf(24)` → `'255.255.255.0'`; `maskOf(22)` → `'255.255.252.0'`.
  - `parseDhcpRange('192.168.1.6 - 192.168.1.254')` → no null; `parseDhcpRange('.100-.200')` → `null`; `parseDhcpRange('')` → `null`.
  - máscara: red `192.168.0.0/22` con subnet `255.255.255.248` → error key `MASK_MISMATCH:net:1`.
  - gateway: `192.168.11.1` en `192.168.10.0/24` → `GATEWAY_OUTSIDE:net:1`.
  - DHCP: `192.168.1.81-192.168.3.194` en `/24` → `DHCP_OUTSIDE`; DHCP `.100-.200` → sin error.
  - overlap misma sede: "LAN" y "Default" `192.168.1.0/24`, ambas loc 5, cliente con 2 sedes → un error `NET_OVERLAP:net:1-2`, label `Superpuestas · LAN / Default`.
  - mismo rango en sedes distintas → 0 errores, 1 warning `RANGE_REPEATED_OTHER_SITE`.
  - sin sede con 1 location → se compara (overlap detectado); con 2 locations → faltante `net:<id>:location`, sin overlap, grupo `Sin sede` al final.
  - faltantes: LAN sin gateway → `net:1:gateway`; Guest sin DNS → `net:1:dns`; Storage sin DNS → nada; LAN sin DHCP → warning `LAN_NO_DHCP`, Guest sin DHCP → nada.
  - WAN: sin red WAN y `hasModem: false` → faltante `wan`; con `hasModem: true` → no.
  - IP repetida: Switch HP y DVR `192.168.0.105` misma sede → error `IP_DUPLICATE:loc:20:1`, label contiene `Switch HP / DVR`, `ip === '192.168.0.105'`; misma IP en sedes distintas → nada.
  - CIDR inválido → `CIDR_INVALID:net:1` y ningún otro error de esa red.
  - `gatewayIsRouter` true cuando `routerIps` incluye el gateway.

- [ ] **Step 2: Run** `cd backend && npx jest src/integrations/infradoc/router-doc/network-doc.rules.spec.ts` → FAIL (módulo no existe).
- [ ] **Step 3: Implement** los tipos y las funciones de arriba. Overlap: `a.start <= b.end && b.start <= a.end`. Usar `>>> 0` para máscaras sin signo.
- [ ] **Step 4: Run** el mismo comando → PASS.
- [ ] **Step 5: Commit** `feat(router-doc): reglas de coherencia de redes por sede`

---

### Task 2: Reglas de routers y par HA (backend, puras)

**Files:**
- Modify: `backend/src/integrations/infradoc/router-doc/router-doc.types.ts`
- Create: `backend/src/integrations/infradoc/router-doc/router-doc.rules.ts`
- Test: `backend/src/integrations/infradoc/router-doc/router-doc.rules.spec.ts`

**Interfaces:**
- Consumes: `RawInfradocAsset` (Task 3 le suma `asset_location_id`; acá usar el campo como opcional).
- Produces (types):
  ```ts
  export type RouterKind = 'mikrotik' | 'unifi' | 'other';
  export type RouterDocField = 'make' | 'model' | 'firmware' | 'purchase' | 'ip' | 'url' | 'haPeer';
  export interface RouterDocEntry { assetId: number; name: string; kind: RouterKind; make: string | null;
    model: string | null; firmware: string | null; purchaseDate: string | null; ip: string | null;
    url: string | null; haRole?: 'master' | 'backup'; locationId: number | null;
    missing: RouterDocField[]; warnings: 'HA_UNTAGGED'[]; infradocUrl: string; }
  export interface HaPairDoc { locationId: number | null; locationName: string; master: RouterDocEntry | null; backup: RouterDocEntry | null; }
  ```
- Produces (functions):
  - `routerKind(make: string | null): RouterKind` — `mikrotik` / `unifi|ubiquiti` / resto.
  - `haRole(tags: { tag_name: string }[] | null | undefined): 'master' | 'backup' | null` — tags `HA Master` / `HA Backup`, case-insensitive, trim.
  - `computeRouterMissing(e: Omit<RouterDocEntry, 'missing' | 'warnings' | 'infradocUrl'>): RouterDocField[]` — make, model, firmware, purchase, ip siempre; `url` solo si `kind === 'unifi'` o `haRole` presente.
  - `haWarnings(description: string | null, role: 'master' | 'backup' | null): 'HA_UNTAGGED'[]` — `/\bHA\b/i` en descripción y `role === null`.
  - `pairHa(entries: RouterDocEntry[], locationName: (id: number | null) => string): { pairs: HaPairDoc[]; singles: RouterDocEntry[] }` — agrupa por `locationId`; en cada sede empareja masters y backups por orden de `assetId`; un lado sin pareja → par con el otro lado `null` y se le agrega `haPeer` a `missing`. Routers sin `haRole` van a `singles`.

- [ ] **Step 1: Write the failing tests:**
  - `routerKind('Mikrotik')`, `('MikroTik ')`, `('mikrotik')` → `'mikrotik'`; `('Unifi')`, `('Ubiquiti')` → `'unifi'`; `('Fortinet')`, `(null)` → `'other'`.
  - `haRole([{ tag_name: 'ha master' }])` → `'master'`; `([{ tag_name: 'Sucursal' }])` → `null`.
  - missing: mikrotik simple sin url → no incluye `'url'`; unifi sin url → incluye `'url'`; HA sin url → incluye `'url'`; firmware null → `'firmware'`; nunca `'serial'`/`'warranty'`.
  - `haWarnings('MASTER HA', null)` → `['HA_UNTAGGED']`; `haWarnings('MASTER HA', 'master')` → `[]`; `haWarnings('CHAPA', null)` → `[]`.
  - `pairHa`: master 15 + backup 16 en loc 3 → 1 par, 0 singles; solo master → par con `backup: null` y master.missing incluye `'haPeer'`; master en loc 3 y backup en loc 4 → 2 pares incompletos.
- [ ] **Step 2: Run** `cd backend && npx jest src/integrations/infradoc/router-doc/router-doc.rules.spec.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router-doc): reglas de ficha de router y emparejado HA`

---

### Task 3: Lectura de redes y sedes de InfraDoc

**Files:**
- Modify: `backend/src/integrations/infradoc/infradoc-assets.service.ts`
- Test: `backend/src/integrations/infradoc/infradoc-assets.service.spec.ts`

**Interfaces:**
- Produces:
  - `RawInfradocAsset` suma `asset_location_id?: string | null`.
  - `getNetworks(infradocClientId: number): Promise<RawInfradocNetwork[]>` — `GET /api/v1/networks/read.php`, params `{ client_id, limit: 500 }`, header `X-API-Key`; mismo manejo que `getAssets` (`'No resource'` → `[]`, otro error → `ServiceUnavailableException`); excluye `network_archived_at` no nulo.
  - `getLocations(infradocClientId: number): Promise<RawInfradocLocation[]>` — `GET /api/v1/locations/read.php`, mismos params y manejo.

- [ ] **Step 1: Write the failing tests** siguiendo el patrón de los tests de `getAssets` del mismo spec: URL contiene `/api/v1/networks/read.php`, params `client_id`; `'No resource'` → `[]`; red archivada excluida; idem `locations/read.php`.
- [ ] **Step 2: Run** `cd backend && npx jest src/integrations/infradoc/infradoc-assets.service.spec.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(infradoc): lectura de redes y sedes por cliente`

---

### Task 4: RouterDocService + endpoint `GET router-doc`

**Files:**
- Create: `backend/src/integrations/infradoc/router-doc/router-doc.service.ts`
- Test: `backend/src/integrations/infradoc/router-doc/router-doc.service.spec.ts`
- Modify: `backend/src/integrations/infradoc/infrastructure.controller.ts`, `infrastructure.controller.spec.ts`, `infradoc-integration.module.ts`

**Interfaces:**
- Consumes: Tasks 1–3. `ClientsService.findClientMeta`, `IntegrationConfigService.getInfraDocConfigDecrypted` (igual que `ServerDocService`).
- Produces:
  ```ts
  export interface RouterDocDto {
    routers: RouterDocEntry[];   // singles
    haPairs: HaPairDoc[];
    networks: NetworkSiteDoc[];
    networkMissing: DocItem[];
    networkErrors: NetworkFinding[];
    networkWarnings: NetworkFinding[];
    networkLoadError: boolean;   // networks/locations fallaron, assets no
  }
  ```
  - `RouterDocService.getForClient(clientId: string): Promise<RouterDocDto>`
  - `GET /infradoc/clients/:clientId/router-doc` (`ParseUUIDPipe`), mismos guards que `server-doc`.

Comportamiento:
- Cliente interno → DTO vacío (`[]`, `networkLoadError: false`). Sin `infradocId` → `NotFoundException`.
- Routers = assets con tipo `firewall/router | router | firewall` (mismo criterio que `InfrastructureService`).
- `assets/read` una vez; `networks` y `locations` con `Promise.allSettled`: si alguna falla → `networkLoadError: true` y listas de red vacías.
- `hasModem` = algún asset tipo `modem/ont`. `routerIps` = IPs de routers. `AssetIp` = todos los assets con `interface_ip`.
- `infradocUrl` igual que server-doc. `url` = `asset_uri` solo para `unifi` o HA, si no `null`.

- [ ] **Step 1: Write the failing tests** (mocks de `InfradocAssetsService`, `ClientsService`, `IntegrationConfigService` como en `server-doc.service.spec.ts`): par HA tagueado sale en `haPairs` y no en `routers`; UniFi sin URL → `missing` incluye `'url'`; networks rechaza → `networkLoadError: true`, routers igual presentes; Modem/ONT presente → sin faltante `wan`. En el controller spec: `getRouterDoc` delega al servicio.
- [ ] **Step 2: Run** `cd backend && npx jest src/integrations/infradoc/router-doc src/integrations/infradoc/infrastructure.controller.spec.ts` → FAIL.
- [ ] **Step 3: Implement** servicio, endpoint y provider en el módulo.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router-doc): endpoint de ficha de routers y redes por cliente`

---

### Task 5: Probe de CNAME HA

**Files:**
- Modify: `backend/src/integrations/infradoc/server-doc/access-probe.service.ts`, `access-probe.service.spec.ts`, `infrastructure.controller.ts`, `infrastructure.controller.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface RouterProbeDto { assetId: number; reachable: boolean; ms: number | null; resolvedIp: string | null; error?: ProbeError; }
  ```
  - `AccessProbeService.probeRouterAsset(assetId: number): Promise<RouterProbeDto>`
  - `POST /infradoc/assets/:assetId/probe-router-access` (`ParseIntPipe`, `@HttpCode(200)`).

Comportamiento:
- Asset inexistente → `NotFoundException`. Asset sin tag HA (`haRole` de Task 2) o sin `asset_uri` → `BadRequestException('El asset no es un router HA con URL')`.
- URL con `https://` si no tiene esquema; hostname con `new URL()`; `dns.promises.lookup(hostname)` (import de `dns`, mockeable con `jest.mock('dns')`). Falla DNS → `{ reachable: false, resolvedIp: null, error: 'dns', ms: null }` sin hacer GET.
- GET con las mismas opciones que `probe()` actual (5 s, `maxRedirects: 0`, `validateStatus: () => true`, `insecureAgent`). Reusar `errorKind`.

- [ ] **Step 1: Write the failing tests:** responde → `reachable: true`, `resolvedIp: '181.1.1.10'`; DNS `ENOTFOUND` → `error: 'dns'`, sin llamada a `httpService.get`; timeout → `error: 'timeout'` con `resolvedIp` presente; asset sin tag HA → `BadRequestException`; controller delega.
- [ ] **Step 2: Run** `cd backend && npx jest src/integrations/infradoc/server-doc/access-probe.service.spec.ts src/integrations/infradoc/infrastructure.controller.spec.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router-doc): probe de CNAME por router HA con IP resuelta`

---

### Task 6: Payload de router y `doc_gap_count`

**Files:**
- Modify: `backend/src/maintenance-logs/log-item.interface.ts`, `backend/src/maintenance-logs/doc-gap-count.ts`, `doc-gap-count.spec.ts`
- Modify: `backend/src/task-config/task-description-defaults.ts` (+ su spec si compara el texto)

**Interfaces:**
- Produces (en `log-item.interface.ts`, reemplaza `RouterEntry` y `RouterMaintenancePayload`; tipos exactos del spec, sección "Payload"):
  ```ts
  export interface RouterChecks { firmware: 'up_to_date' | 'updated' | 'pending'; backup: 'yes' | 'no';
    vpnDisabledUsers?: 'none' | 'removed' | 'remaining'; natOpenNoAddressList?: 'none' | 'found'; dualIsp: 'yes' | 'no' | 'single'; }
  export interface RouterEntry { routerId: number; routerName: string; firmwareUpdated?: boolean; backupDone?: boolean;
    firmwareVersion?: string; kind?: 'mikrotik' | 'unifi' | 'other'; haRole?: 'master' | 'backup'; checks?: RouterChecks; }
  export interface HaPairChecks { vrrpRoles: 'ok' | 'problem'; priority: 'ok' | 'problem'; sameVersion: 'ok' | 'problem'; syncScript: 'ok' | 'errors' | 'none'; }
  export interface HaPairEntry { masterId: number; backupId: number; checks: HaPairChecks;
    probes?: { assetId: number; reachable: boolean; sameIp: boolean }[]; }
  export interface RouterDocCheck { missing: string[]; errors: string[]; warnings: string[]; labels: Record<string, string>; checkedAt: string; }
  export interface RouterMaintenancePayload { type: 'ROUTER_MAINTENANCE'; router: RouterEntry[]; haPairs?: HaPairEntry[]; docCheck?: RouterDocCheck; notes?: string; }
  ```
  - `docGapCountOf`: `ROUTER_MAINTENANCE` con `docCheck` objeto → `missing.length + errors.length`; sin `docCheck` → `null`.
- Descripción por defecto de `ROUTER_MAINTENANCE`:
  ```
  Control mensual preventivo sobre routers y firewalls de la infraestructura del cliente.

  Se verifican los siguientes puntos:
  - Ficha InfraDoc de cada router y de las redes del cliente (faltantes y errores)
  - Firmware al día y backup de configuración
  - Usuarios VPN deshabilitados y NAT abiertos al mundo sin address-list (MikroTik)
  - Si hay dos proveedores, ambos enlaces activos
  - En pares HA MikroTik: roles y prioridad VRRP, misma versión y script de sync sin errores
  ```
  seguido de `${CLOSING_NOTE}` como hoy.

- [ ] **Step 1: Write the failing tests** en `doc-gap-count.spec.ts`: router sin docCheck → `null`; router con `missing: ['wan']`, `errors: ['NET_OVERLAP:net:1-2', 'HA_SAME_IP:15-16']` → `3`.
- [ ] **Step 2: Run** `cd backend && npx jest src/maintenance-logs src/task-config` → FAIL.
- [ ] **Step 3: Implement** tipos, conteo y texto. Revisar con `npx tsc --noEmit -p backend` que nada más use `RouterEntry.firmwareUpdated` como obligatorio.
- [ ] **Step 4: Run** `cd backend && npx jest src/maintenance-logs src/task-config && npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `feat(router-doc): payload del checklist y conteo de doc incompleta para routers`

---

### Task 7: Modelos y servicio del frontend

**Files:**
- Create: `frontend/src/app/core/models/router-doc.models.ts`
- Modify: `frontend/src/app/core/models/maintenance-log.models.ts`, `frontend/src/app/core/services/infradoc.service.ts` (+ spec si existe)

**Interfaces:**
- Produces: espejo TS de `RouterDocDto`, `RouterDocEntry`, `HaPairDoc`, `NetworkSiteDoc`, `NetworkRow`, `DocItem`, `NetworkFinding`, `RouterProbe` (= `RouterProbeDto`) y de los tipos de payload de Task 6 (mismos nombres).
  - `InfradocService.getRouterDoc(clientId: string): Observable<RouterDoc>` → `GET ${apiUrl}/infradoc/clients/${clientId}/router-doc`
  - `InfradocService.probeRouterAccess(assetId: number): Observable<RouterProbe>` → `POST .../infradoc/assets/${assetId}/probe-router-access` con `{}`.

- [ ] **Step 1: Write the failing test** (patrón del spec existente del servicio, `HttpTestingController`): las dos URLs y métodos.
- [ ] **Step 2: Run** `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/core/services/infradoc.service.spec.ts"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router-doc): modelos y servicio de ficha de routers en el frontend`

---

### Task 8: Extraer la cáscara de ficha a `shared/`

Regla del proyecto: antes de crear cards que dupliquen `server-doc-card`, extraer lo común.

**Files:**
- Create: `frontend/src/app/shared/components/doc-card-shell/doc-card-shell.component.{ts,html,scss,spec.ts}`
- Create: `frontend/src/app/shared/components/doc-card-shell/_doc-card-body.scss` (estilos de contenido proyectado: `.fi-row`, `.fi-row-lbl`, `.fi-vals`, `.kv*`, `.acc*`, `.probe*`, `.fi-notes`, `.fi-note`, `.fi-errs`, `.fi-err`, `.fi-actions`, `.chips`, `.chip-crit`)
- Modify: `frontend/src/app/shared/shared.module.ts`, `server-doc-card.component.{html,scss}`

**Interfaces:**
- Produces: `DocCardShellComponent`, selector `app-doc-card-shell`.
  - Inputs: `title: string`, `subtitle: string | null`, `state: 'ok' | 'warn' | 'err' | 'ha'`, `gapCount: number | null` (null = no mostrar chip), `readOnlyBadge = false`, `expanded = false`, `collapsible = true`.
  - Output: `expandedChange: EventEmitter<boolean>`.
  - Slots: `<ng-content select="[badges]">` (badges extra antes del chip) y `<ng-content>` (cuerpo, visible si `expanded`).
  - Renderiza dot, título/subtítulo, badges, chip `doc incompleta · N` / `doc completa`, `mat-icon-button` de colapsar (mismo SVG que hoy).
- `SharedModule` declara y exporta el componente e importa `MatButtonModule` (verificar que `TasksModule` ya importa `SharedModule`; si no, agregarlo).

- [ ] **Step 1: Write the failing test** `doc-card-shell.component.spec.ts`: con `gapCount: 3` muestra `doc incompleta · 3`; con `0` muestra `doc completa`; con `null` ninguno; click en el botón emite `expandedChange(true)`; el cuerpo proyectado no se renderiza con `expanded=false`.
- [ ] **Step 2: Run** `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/shared/components/doc-card-shell/**/*.spec.ts"` → FAIL.
- [ ] **Step 3: Implement** el shell y refactorizar `server-doc-card` para usarlo (`@use` del partial en su scss), sin cambiar comportamiento.
- [ ] **Step 4: Run** el include del shell y `--include="src/app/features/technician/task-drawer/server-host-form/**/*.spec.ts"` → PASS (los specs existentes de server-doc-card no cambian).
- [ ] **Step 5: Commit** `refactor(shared): extraer cáscara de ficha InfraDoc a shared`

---

### Task 9: `buildRouterDocCheck` y constantes del checklist

**Files:**
- Create: `frontend/src/app/features/technician/task-drawer/router-form/router-doc-check.ts`
- Test: `.../router-form/router-doc-check.spec.ts`
- Create: `.../router-form/router-checklist.constants.ts`

**Interfaces:**
- Produces:
  - `ROUTER_FIELD_LABELS: Record<RouterDocField, string>` = `{ make: 'Marca', model: 'Modelo', firmware: 'Firmware', purchase: 'Compra', ip: 'IP', url: 'URL', haPeer: 'Par HA' }`.
  - `allRouters(doc: RouterDoc): RouterDocEntry[]` — singles + master/backup no nulos de los pares.
  - `haSameIp(pair: HaPairDoc, probes: Map<number, RouterProbe>): boolean` — ambos `resolvedIp` no nulos e iguales.
  - `buildRouterDocCheck(doc: RouterDoc, probes: Map<number, RouterProbe>, checkedAt: string): RouterDocCheck`:
    - `missing`: por router `r:<assetId>:<field>` (label `<router> · <ROUTER_FIELD_LABELS[field]>`) + `doc.networkMissing` keys.
    - `errors`: `doc.networkErrors` keys + `HA_SAME_IP:<masterId>-<backupId>` por par con `haSameIp` (label `Par HA <sede> · CNAME con la misma IP`).
    - `warnings`: códigos de `networkWarnings` + `HA_UNTAGGED:<assetId>`.
    - `labels`: key → label de todo lo anterior.
    - Si `doc.networkLoadError`, solo lo de routers.
  - `router-checklist.constants.ts`: `NEGATIVE_VALUES = ['pending', 'remaining', 'found', 'no', 'problem', 'errors']`; `ROUTER_CHECK_ITEMS` y `HA_CHECK_ITEMS`: arrays `{ control: string; question: string; options: { value: string; label: string }[]; help: string | null; kinds: RouterKind[] }` con preguntas, opciones y "dónde mirar" exactamente como la tabla "Checklist" del spec. `UNIFI_NOT_APPLICABLE = 'VRRP, usuarios VPN y NAT no aplican (lo gestiona el controller)'`. `TICKET_REMINDER = 'Abrí el ticket en Odoo antes de resolver o escalar'`.

- [ ] **Step 1: Write the failing tests:** firmware faltante en router 15 → `missing` incluye `r:15:firmware` y `labels['r:15:firmware']` = `'<nombre> · Firmware'`; par con dos probes `resolvedIp: '181.1.1.10'` → `errors` incluye `HA_SAME_IP:15-16`; IPs distintas → no; `networkLoadError` → sin claves `net:`; sin valores técnicos en `labels` (ninguna label contiene el `ip` de un `IP_DUPLICATE`).
- [ ] **Step 2: Run** `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/features/technician/task-drawer/router-form/router-doc-check.spec.ts"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router-doc): armado del control de documentación de routers`

---

### Task 10: `NetworkDocCardComponent`

**Files:**
- Create: `.../router-form/network-doc-card/network-doc-card.component.{ts,html,scss,spec.ts}`
- Modify: `frontend/src/app/features/tasks/tasks.module.ts` (declarar)

**Interfaces:**
- Consumes: `DocCardShellComponent`, modelos de Task 7.
- Produces: selector `app-network-doc-card`. Inputs: `doc: RouterDoc | null`, `saved: RouterDocCheck | null`, `loading = false`, `loadError = false`, `readOnly = false`.
  - Vivo: shell con título `<n> redes · <m> sedes`; una tabla por sede (columnas Red / CIDR-VLAN / Gateway / DHCP / DNS, como el mockup; celda roja si la red tiene error/faltante de ese campo, gateway verde si `gatewayIsRouter`); bloque `.fi-errs` con labels de `networkErrors` (en vivo, `IP_DUPLICATE` muestra además la `ip`); `.fi-notes` con warnings. `gapCount` = `networkMissing.length + networkErrors.length`. Abierta si `gapCount > 0`.
  - `networkLoadError` → subtítulo "No se pudo leer las redes de InfraDoc", sin chip.
  - Solo lectura: chips con `saved.labels` de las claves de red (`net:*`, `wan`, códigos de red) en filas "Faltaban" / "Errores".
  - Link "Abrir redes en InfraDoc" no se incluye (no hay URL de lista de redes en el DTO; decisión del builder si la agrega).

- [ ] **Step 1: Write the failing tests:** dos sedes → dos tablas con sus nombres; error `MASK_MISMATCH` → texto `máscara` visible y chip `doc incompleta · N` correcto; `loadError` → texto "No se pudo leer"; solo lectura con `saved.labels` → chips con esas etiquetas.
- [ ] **Step 2: Run** `--include=".../router-form/network-doc-card/**/*.spec.ts"` → FAIL.
- [ ] **Step 3: Implement.** Template con `*ngFor`/`*ngIf` y Material; sin elementos nativos interactivos.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router-doc): ficha de redes del cliente por sede`

---

### Task 11: `RouterDocCardComponent` y `HaPairChecksComponent`

**Files:**
- Create: `.../router-form/router-doc-card/router-doc-card.component.{ts,html,scss,spec.ts}`
- Create: `.../router-form/ha-pair-checks/ha-pair-checks.component.{ts,html,scss,spec.ts}`
- Modify: `tasks.module.ts` (declarar; importar `MatButtonToggleModule` si falta)

**Interfaces:**
- `app-router-doc-card` — Inputs: `entry: RouterDocEntry | null` (suelto) **o** `pair: HaPairDoc | null`; `probes: Map<number, RouterProbe>`; `probing = false`; `readOnly = false`; `savedLabels: string[] | null` (solo lectura: labels de `r:<id>:*` y `HA_SAME_IP` de este router/par). Output: `probe: EventEmitter<number[]>` (assetIds a probar).
  - Suelto: badge de marca (`MikroTik`/`UniFi`), fila Equipo (firmware, compra, IP; "falta" en rojo), fila Site con link si `kind === 'unifi'`.
  - Par: título `Par HA · <sede>`, badge `HA`, filas Master/Backup con valores + URL + resultado del probe (`responde · <resolvedIp> · <ms> ms` / `no responde`); `.fi-errs` con "Master y backup resuelven a la misma IP…" si `haSameIp`; botón `mat-stroked-button` **Probar accesos** (emite los dos ids, deshabilitado si `probing` o sin URLs). Aviso `HA_UNTAGGED` en `.fi-notes`.
  - `gapCount` = faltantes del router (o de ambos) + 1 si `haSameIp`.
- `app-ha-pair-checks` — Inputs: `group: FormGroup` (controles `vrrpRoles`, `priority`, `sameVersion`, `syncScript`), `readOnly`. Renderiza `HA_CHECK_ITEMS` con `mat-button-toggle-group formControlName`, la línea "↳ dónde mirar", `TICKET_REMINDER` bajo un ítem con valor en `NEGATIVE_VALUES`, y aviso suave "Sin script de sync todavía" si `syncScript === 'none'`.

- [ ] **Step 1: Write the failing tests:** par con IPs iguales → texto "misma IP" visible y chip suma 1; click en Probar accesos emite `[15, 16]`; UniFi suelto muestra link del site; ha-pair-checks: elegir `problem` en `sameVersion` muestra el recordatorio de ticket; `none` en `syncScript` muestra el aviso.
- [ ] **Step 2: Run** `--include=".../router-form/{router-doc-card,ha-pair-checks}/**/*.spec.ts"` → FAIL.
- [ ] **Step 3: Implement** ambos usando `DocCardShellComponent` y el partial de estilos.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(router-doc): ficha de router y par HA con controles del par`

---

### Task 12: Checklist por router e integración en `RouterFormComponent`

**Files:**
- Modify: `.../router-form/router-device-card/router-device-card.component.{ts,html,scss,spec.ts}`
- Modify: `.../router-form/router-form.component.{ts,html,scss,spec.ts}`

**Interfaces:**
- Consumes: Tasks 7–11.
- `RouterDeviceCardComponent` — Inputs: `device: InfraAsset`, `group: FormGroup`, `kind: RouterKind`, `readOnly`. Renderiza `ROUTER_CHECK_ITEMS` filtrados por `kind` con `mat-button-toggle-group`; `mat-form-field` "Versión instalada" si `firmware === 'updated'`; recordatorio de ticket en negativos; en `unifi`, línea `UNIFI_NOT_APPLICABLE`.
- `RouterFormComponent`:
  - Inyecta `InfradocService`; en `ngOnChanges` con `infrastructure` y `!readOnly` llama `getRouterDoc(task.clientId)` → `routerDoc`, `docLoading`, `docLoadError`. En solo lectura no llama (usa `savedPayload.docCheck`).
  - `routerKindOf(make: string | null): RouterKind` local (misma regla que backend; preferir `routerDoc` si el router está ahí).
  - Form: `routers` FormArray (un grupo por `infrastructure.routers`) con controles `firmware`, `firmwareVersion`, `backup`, `vpnDisabledUsers`, `natOpenNoAddressList`, `dualIsp`; `Validators.required` en los que aplican al `kind`; `firmwareVersion` requerido solo si `firmware === 'updated'`. `haPairs` FormArray con un grupo por par completo de `routerDoc.haPairs` (los 4 controles, requeridos).
  - `probeHa(ids: number[])` → `probeRouterAccess` por id, guarda en `probes: Map<number, RouterProbe>`.
  - `submit()`: si `form.invalid` → `markAllAsTouched()` y no emite. `save()` emite siempre.
  - `buildPayload()`: `router[]` con `routerId`, `routerName`, `kind`, `haRole`, `checks` (sin claves de controles no aplicables), `firmwareVersion` si hay; **sin** `firmwareUpdated`/`backupDone`. `haPairs[]` con `checks` y `probes` (`sameIp` de `haSameIp`). `docCheck = buildRouterDocCheck(...)` si `routerDoc` cargó; si `docLoadError`, sin `docCheck`.
  - `patchFormFromPayload`: si la entrada tiene `checks` → patch directo; si es legado → `firmwareUpdated: true → firmware: 'updated'` + versión, `backupDone: true → backup: 'yes'`, `false` queda vacío. Mismo mapeo en solo lectura.
  - Template: `app-network-doc-card` arriba (una vez), después por par `app-router-doc-card [pair]` + `app-ha-pair-checks`, después por router suelto `app-router-doc-card [entry]`, y por cada router `app-router-device-card`; notas al final como hoy.

- [ ] **Step 1: Write the failing tests** (`router-form.component.spec.ts`, mock de `InfradocService`):
  - `buildPayload` con checks completos → `router[0].checks` correcto, sin `firmwareUpdated`.
  - UniFi → `checks` sin `vpnDisabledUsers` ni `natOpenNoAddressList`, y el form es válido sin ellos.
  - `submit()` con un toggle vacío no emite `requestComplete`; `save()` sí emite.
  - legado `{ firmwareUpdated: true, firmwareVersion: '7.14', backupDone: false }` → form `firmware: 'updated'`, `firmwareVersion: '7.14'`, `backup: null`.
  - `getRouterDoc` con error → payload sin `docCheck` y `submit()` emite si el checklist está completo (Review Focus 2).
  - router en `infrastructure.routers` ausente de `routerDoc` → su device card se renderiza igual (Review Focus 3).
  - par incompleto (backup `null`) → `haPairs` del form vacío (Review Focus 4).
  - solo lectura con payload legado sin `docCheck` → no llama `getRouterDoc` y no muestra chip (Review Focus 5).
  - par completo + probes con misma IP → `docCheck.errors` incluye `HA_SAME_IP:15-16`.
  - `router-device-card.component.spec.ts`: MikroTik muestra 5 ítems; UniFi 3 + la línea de no aplica; `pending` muestra el recordatorio de ticket.
- [ ] **Step 2: Run** `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless --include="src/app/features/technician/task-drawer/router-form/**/*.spec.ts"` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** el mismo include + `--include="src/app/features/technician/task-drawer/**/*.spec.ts"` → PASS.
- [ ] **Step 5: Commit** `feat(router-doc): checklist de red y fichas en el mantenimiento de router`

---

### Task 13: Documentación

**Files:**
- Modify: `docs/manual-usuario.md` (sección mantenimiento de router: fichas, par HA, tags `HA Master`/`HA Backup`, checklist y "dónde mirar")
- Modify: `docs/infradoc/api.md` (networks y locations pasan a "consumidos" en la tabla de la sección 6; convención de tags HA; tipos de red de usuarios)
- Modify: `CLAUDE.md` (regla nueva o extensión de la 7: ficha de router/redes, `docCheck` de router como excepción acotada a la regla 3; `/tasks` filtro sin cambios)

- [ ] **Step 1:** Escribir las secciones (español, conciso, sin código).
- [ ] **Step 2:** `cd backend && npx jest` y `cd frontend && npx ng test --watch=false --browsers=ChromeHeadless` completos → sin fallos nuevos respecto de `develop`.
- [ ] **Step 3: Commit** `docs(router-doc): manual, api de InfraDoc y CLAUDE.md`

---

## Verificación manual (después del plan, con Leandro)

- Cargar tags `HA Master`/`HA Backup` en un par real (Atalaya).
- Desde el server de InfraOps: abrir una tarea `ROUTER_MAINTENANCE` de un cliente con par HA y otro con UniFi; Probar accesos; cerrar y ver el chip y el filtro "Doc incompleta" en `/tasks`.
