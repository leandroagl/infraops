# Ficha InfraDoc y prueba de accesos en mantenimiento de servidores — Diseño

Fecha: 2026-12-06
Estado: aprobado
Branch: `feature/server-doc-check`
Mockup: `docs/mockups/server-doc-check-v1.html`

## Intención y por qué

Omar busca en InfraDoc accesos externos (ej. el XClarity de un cliente) y no están cargados.
La documentación se descuida porque nadie la revisa de forma sistemática, y eso genera fricción
con el equipo.

Se aprovecha el mantenimiento mensual de servidores (`SERVER_HOST_MAINTENANCE`), que ya pasa
por cada host, para mostrar **en vivo** qué le falta a la ficha del host en InfraDoc y para
**probar que los accesos externos respondan**. No se suma una tarea nueva: es un bloque más del
drawer existente.

Foto del estado actual (API real, 2026-12-06, 52 servers activos): CPU/RAM/storage cargados en
3/52, garantía 15/52, compra 26/52, serie 35/52. De 213 VMs, solo 31 vinculadas a su host. De
las URLs, 14 servers las tienen en orden invertido contra 12 en el orden estándar.

## Goals

- Bloque **Ficha InfraDoc** por host en el drawer de `SERVER_HOST_MAINTENANCE`, arriba de las
  cards ESXi/Windows y BMC existentes (que no cambian).
- Detección de **faltantes** contra un mínimo fijo, igual para todos los clientes.
- URLs clasificadas **por puerto** (no por slot) con avisos suaves de orden y convención.
- Botón **Probar accesos**: responde / no responde por URL, ejecutado desde el backend.
- Cruce de VMs: las que corren en ESXi y no están documentadas en InfraDoc.
- Chip **doc incompleta · N** en la tarea cerrada (DONE / ESCALATED), visible en la lista.
- Tarea cerrada: la ficha muestra solo lo guardado en el log.

## Non-goals

- Credenciales (módulo Credentials de ITFlow): fuera. La key de InfraOps no tiene ni debe
  tener esa área.
- Score de completitud: ITFlow 26 ya lo tiene.
- Otros TaskTypes (QNAP, router, Veeam): después, reusando el mismo patrón.
- Auditoría semestral de documentación.
- Identificar el producto (iLO/iDRAC/ESXi) por el contenido de la página: probado contra
  67 URLs, no es consistente (la UI de ESXi es una SPA sin título).
- Escribir en InfraDoc: InfraOps solo lee.

## Anti-goals

- No es un TaskStatus nuevo ni bloquea el cierre de la tarea.
- No abre tickets en Odoo ni se engancha a las señales de desvío.
- No cachea datos de InfraDoc (regla 3): el log guarda el **resultado del control**, no los
  valores de la ficha.

## Reglas de negocio

### Mínimo documentable por host

| Grupo | Campo | Fuente InfraDoc | ESXi | Windows | Windows + Hyper-V |
|---|---|---|---|---|---|
| Header | Marca, Modelo | `asset_make`, `asset_model` | ✔ | ✔ | ✔ |
| Header | SO | `asset_os` | ✔ | ✔ | ✔ |
| Hardware | Serie | `asset_serial` | ✔ | ✔ | ✔ |
| Hardware | CPU, RAM, Storage | `asset_specs.cpu/ram_gb/storage` | ✔ | ✔ | ✔ |
| Ciclo | Compra, Garantía | `asset_purchase_date`, `asset_warranty_expire` | ✔ | ✔ | ✔ |
| VMware / Host | IP interfaz principal | `asset_interfaces` (`interface_primary=1`) | ✔ | ✔ | ✔ |
| VMware | URL VMware | `asset_uri` / `asset_uri_2` (puerto 34x) | ✔ | no aplica | no aplica |
| BMC | IP interfaz BMC | `asset_interfaces` (no primaria) | ✔ | ✔ | ✔ |
| BMC | URL BMC | `asset_uri` / `asset_uri_2` (puerto 69x) | ✔ | ✔ | ✔ |
| VMs | Al menos 1 VM vinculada | VMs con `asset_specs.vm_host` = id o nombre del host | ✔ | no aplica | ✔ |
| VMs | Cada VM de ESXi documentada | cruce con el control VMware | ✔ | — | — (sin integración Hyper-V) |

- **Windows** = `asset_os` empieza con "windows" (mismo criterio que hoy `isWindowsHost`).
- **Hyper-V** = el asset tiene el tag `Hyper-V` (`tags[].tag_name`, sin distinguir mayúsculas).
- Cada campo vacío cuenta **1 faltante**. Cada VM de ESXi sin documentar cuenta 1 faltante.
- La garantía se valida solo como "cargada". Su vencimiento lo cubre Vencimientos.

### Clasificación de URLs

- Se toma el puerto de cada URL (`asset_uri`, `asset_uri_2`), con o sin esquema.
- Puerto **344–348** → VMware. Puerto **693 en adelante, dentro de 69x** → BMC.
- Convención: VMware `344+n` va en pareja con BMC `694+n`.

Avisos suaves (se muestran, **no** cuentan como faltante):

| Código | Cuándo |
|---|---|
| `URL_ORDER` | Las dos URLs presentes y en orden invertido (esperado: URL 1 = BMC, URL 2 = VMware) |
| `BMC_PORT_CONVENTION` | Puerto BMC fuera de la pareja esperada (ej. 693 con 344/345) |
| `URL_UNCLASSIFIED` | URL con un puerto que no es 34x ni 69x, o sin puerto |
| `VM_NOT_IN_ESXI` | VM vinculada en InfraDoc que no aparece en ESXi (posible baja) |

### Prueba de accesos

- La dispara el técnico con **Probar accesos** (no corre sola al abrir el drawer).
- La ejecuta el **backend**: desde una PC, 26/67 URLs dieron timeout, posiblemente porque el
  NAT solo acepta la IP de origen de ONDRA.
- `GET` a la URL, timeout **5 s**, certificados autofirmados aceptados, sin seguir redirects.
- **Responde** = cualquier respuesta HTTP (incluso 401/403/500). **No responde** = timeout,
  conexión rechazada, error de DNS o de TLS.
- "No responde" se muestra como indicador propio ("no responde · revisar NAT") y **no** cuenta
  como faltante.
- Seguridad: el endpoint recibe el `assetId`, **nunca una URL**. El backend lee las URLs de
  InfraDoc. Así no queda un proxy abierto a cualquier destino (SSRF).

### Cruce de VMs

- Requiere que se haya ejecutado el control VMware del host en ese mantenimiento. Si no se
  ejecutó, la fila muestra "ejecutá el control VMware para comparar".
- Hoy el colector (`collectors/vmware/vmware_health.py`) devuelve solo contadores. Se agrega
  `vms.names: string[]`.
- Match por nombre corto: sin distinguir mayúsculas, espacios recortados y sin sufijo de
  dominio (todo lo que va después del primer `.`) de ambos lados. Convención: las VMs se
  nombran sin dominio.

## Arquitectura

### Backend

1. **`InfradocAssetsService.getInterfaces(assetId)`** — nuevo: `asset_interfaces/read.php`.
   Devuelve las interfaces con `interface_primary` e `interface_name`.
2. **Fix de BMC existente** — `InfrastructureService.resolveBmc` busca la interfaz BMC en
   filas de `assets/read` que solo traen la primaria, así que `bmcIp` llega `null`. Pasa a usar
   `getInterfaces`. Va como commit separado dentro del branch.
3. **`ServerDocService`** (en `integrations/infradoc/`) — arma la ficha de los servers de un
   cliente y calcula faltantes y avisos. Toda la lógica de reglas vive acá (TDD).
4. **Endpoints** en `InfrastructureController`:
   - `GET /infradoc/clients/:clientId/server-doc` → `ServerDocDto[]`, uno por server.
   - `POST /infradoc/assets/:assetId/probe-access` → `AccessProbeDto[]`, uno por URL clasificada.
   - Roles: los mismos que hoy pueden abrir el drawer de la tarea.
5. **`AccessProbeService`** — `GET` con `https.Agent({ rejectUnauthorized: false })`, timeout
   5 s, `maxRedirects: 0`. Las URLs de un host se prueban en paralelo.
6. **Colector VMware** — agrega `names` a `vms`. Cambio aditivo: los logs viejos no lo tienen.

```ts
interface ServerDocDto {
  assetId: number;
  name: string;
  make: string | null; model: string | null; os: string | null;
  kind: 'esxi' | 'windows' | 'hyperv';
  serial: string | null;
  cpu: string | null; ramGb: string | null; storage: string | null;
  purchaseDate: string | null; warrantyExpire: string | null;
  primaryIp: string | null; primaryIfaceName: string | null;
  bmcIp: string | null; bmcType: string | null;          // normalizado: iLO / iDRAC / xClarity
  vmwareUrl: { url: string; port: number } | null;
  bmcUrl: { url: string; port: number } | null;
  linkedVms: string[];                                     // nombres de VMs con vm_host = este host
  missing: DocField[];                                     // faltantes sin contar el cruce de VMs
  warnings: DocWarning[];
  infradocUrl: string;                                     // link "Abrir en InfraDoc"
}

interface AccessProbeDto {
  kind: 'vmware' | 'bmc';
  port: number;
  reachable: boolean;
  ms: number | null;
  error?: 'timeout' | 'refused' | 'dns' | 'tls' | 'other';
}
```

El DTO es la respuesta en vivo y **no se persiste**.

### Payload (lo que se guarda)

Se extiende `ServerHostPayload` (cambio aditivo, jsonb, sin migración del log):

```ts
interface DocCheckEntry {
  hostId: number;
  hostName: string;
  missing: string[];              // claves de campo: 'cpu', 'warranty', 'bmcUrl', 'vm:SQL02'…
  warnings: DocWarning[];
  probes?: { kind: 'vmware' | 'bmc'; port: number; reachable: boolean }[];
  checkedAt: string;
}

interface ServerHostPayload {
  // …campos existentes
  docCheck?: DocCheckEntry[];
}
```

- Solo nombres de campo, códigos de aviso, puertos y resultados. **Nunca** valores de InfraDoc
  (serie, CPU, IPs, URLs). Es el mismo criterio de excepción acotada que `expiration_tickets`.
- Los nombres de VM vienen del control VMware (ESXi), no de InfraDoc.

### Chip en la lista de tareas

- Nueva columna en `maintenance_task`: `doc_gap_count integer NULL` (migración).
- Se setea al guardar un log `SERVER_HOST_MAINTENANCE` con `docCheck`: suma de `missing` de
  todos los hosts. `NULL` = tarea sin control de doc (viejas u otros tipos).
- La lista (`cycle-table`) muestra `doc incompleta · N` (warn) en la celda de Estado, junto
  al badge, cuando la tarea está DONE o ESCALATED y `doc_gap_count > 0`. Lo ven todos los roles.
- Filtro en la misma columna, como el resto: el select de Estado del header suma la opción
  **"Doc incompleta"** (tareas con `doc_gap_count > 0`, cualquier estado cerrado).
- Alternativa descartada: leer el jsonb del log en cada listado. Es más caro y acopla la lista
  al payload.

### Frontend

- **`ServerDocCardComponent`** (`task-drawer/server-host-form/server-doc-card/`), una instancia
  por host. Recibe `ServerDocDto` (modo vivo) o `DocCheckEntry` (modo solo lectura), más el
  resultado del control VMware para el cruce de VMs.
- Estados según el mockup: incompleta (abierta), completa (colapsada), sin probar / probada,
  solo lectura.
- `ServerHostFormComponent`: carga `server-doc` al abrir, renderiza la card arriba de cada host
  e incluye `docCheck` en el payload al completar.
- Reutilizar badges y estilos de `shared/` y el patrón de device card. El chip BMC normalizado
  ya existe en `BmcHostCardComponent.bmcTypeLabel`: extraerlo a un pipe en `shared/pipes/`.
- Todo con Angular Material (`mat-stroked-button`, `mat-icon-button` para colapsar).

## Manejo de errores

- InfraDoc caído o sin config: la ficha muestra "No se pudo leer InfraDoc" y no bloquea el
  resto del drawer ni el cierre. El log no guarda `docCheck` para ese host.
- `asset_interfaces` falla para un host: las IPs quedan como "sin datos" (neutral, no
  faltante) y se muestra un aviso.
- Si falla la prueba de un acceso, solo afecta a esa URL.

## Testing

- **Backend (Jest):** clasificación de puertos y avisos (tabla de casos reales: 344/694,
  693/344, invertidas, sin puerto, 8006); faltantes por tipo (ESXi / Windows / Hyper-V); cruce
  de VMs; `AccessProbeService` con mocks de timeout, refused, DNS, 401 (= responde);
  `doc_gap_count` al guardar el log; fix de `resolveBmc`.
- **Frontend (Karma/Jasmine):** `ServerDocCardComponent` en sus estados; armado de `docCheck`
  en el payload.
- **Manual:** probar contra InfraDoc real desde el server de InfraOps (no desde una PC).

## Decisiones cerradas (2026-12-06)

1. VMs: match por nombre corto, sin dominio (casi ninguna VM debe tener dominio).
2. El chip "doc incompleta" lo ven todos los roles.
3. Filtro: opción "Doc incompleta" en el select de Estado del header, como el resto de filtros
   de columna.
