# Ficha InfraDoc, redes y checklist en mantenimiento de router/firewall — Diseño

Fecha: 2026-12-06
Estado: aprobado
Branch: `feature/router-doc-check`
Mockup: `docs/mockups/router-doc-check-v1.html`
Antecedente: `docs/superpowers/specs/2026-12-06-server-doc-check-design.md` (mismo patrón)

## Intención y por qué

`ROUTER_MAINTENANCE` hoy solo registra "se actualizó el firmware" y "backup hecho". Es pobre a
nivel red y no ayuda a mantener la documentación de InfraDoc, que está muy incompleta para
routers y redes. Se repite la idea de la ficha de servidores: el mantenimiento mensual, que ya
pasa por cada router, muestra **en vivo** qué falta o está mal en InfraDoc, y se suma un
checklist de red concreto con ayuda de "dónde mirar" para técnicos juniors (sobre todo en pares
HA MikroTik, una arquitectura que los JR no conocen).

Caso que motivó parte del alcance: una IP fija de un server se superpuso con el pool VPN de un
MikroTik y generó conflicto.

Foto del estado actual (API real, 2026-12-06):

- **72 routers en 42 clientes.** MikroTik 41, UniFi/Ubiquiti 21, Fortinet 3, TP-Link 2, sin
  marca 5. 21 clientes con 1 router, 14 con 2, 7 con 3+. Pares HA marcados solo en la descripción
  ("MASTER HA" / "BACKUP HA").
- Ficha: marca 67/72, modelo 68/72, IP 70/72, firmware (`asset_os`) 14/72, compra 6/72, URL 11/72.
- **163 redes en 45 clientes.** Todos los clientes con router tienen al menos una red.
  En la misma sede: 24 pares de redes superpuestas (casi todas "LAN"/"Default" duplicadas),
  21 IPs repetidas entre equipos (algunas son conflictos reales: switch y DVR, NVR y UPS).
  4 máscaras ≠ CIDR, 3 gateways fuera de la red, 4 DHCP fuera de la red, 33 LAN sin DNS.
- **WAN casi no documentada:** 8 clientes con red WAN, 2 Modem/ONT en toda la base.
- El tipo de red `VPN` en InfraDoc se usa para LANs de sucursales unidas por túnel, **no** para
  el pool de clientes VPN, que no está documentado en ningún lado.

## Goals

- **Ficha de redes del cliente**, una vez por tarea (hay una `ROUTER_MAINTENANCE` por cliente),
  arriba de los routers, agrupada por sede.
- **Ficha InfraDoc por router**, con el mínimo fijo según tipo (MikroTik / UniFi / otro).
- **Par HA MikroTik**: una ficha para master + backup, CNAME por router probado, y controles del
  par.
- **Checklist por router** que reemplaza las dos checkboxes actuales, con línea "↳ dónde mirar".
- Reusar el chip **doc incompleta · N**, la columna `doc_gap_count` y el filtro "Doc incompleta".

## Non-goals

- **Pool VPN contra IPs fijas**: no hay dónde documentarlo en InfraDoc (en MikroTik el pool vive
  dentro del rango de la LAN; cargarlo como red la marca como superpuesta; `network_ips` es por IP,
  no por rango). Va a la **fase 2** (colector MikroTik que lee `/ip pool` del router).
- **Colector MikroTik / datos de UniFi automáticos**: fase 2. En esta iteración el checklist es
  manual.
- **Detectar cambios de config**: se cubre en paralelo con la automatización de backups.
- **Revisar que cada port forward esté justificado**: descartado. Se reemplaza por "NAT abiertos al
  mundo sin address-list".
- **Probar el failover**: reemplazado por "si hay 2 proveedores, ambos activos".
- Serie y garantía del router: no interesan.
- Escribir en InfraDoc: InfraOps solo lee.

## Anti-goals

- No es un TaskStatus nuevo ni bloquea el cierre.
- No cachea InfraDoc (regla 3): el log guarda el **resultado del control** (claves, códigos,
  conteos), nunca valores de la ficha. Misma excepción acotada que `docCheck` de servidores.
- No abre tickets solo. Un resultado negativo del checklist muestra el recordatorio de abrir
  ticket Odoo primero (regla 1), como el resto de los controles.

## Reglas de negocio

### Clasificación del router

Por `asset_make` (sin distinguir mayúsculas, recortado):

| Valor | Kind |
|---|---|
| `mikrotik` | `mikrotik` |
| `unifi`, `ubiquiti` | `unifi` |
| cualquier otro o vacío | `other` |

### Par HA (solo MikroTik)

- Se arma por **tag** de InfraDoc: `HA Master` y `HA Backup` (sin distinguir mayúsculas), dentro
  del mismo cliente y la misma sede (`asset_location_id`).
- Si un cliente tiene un `HA Master` y un `HA Backup` en la misma sede → par. Si falta uno de los
  dos → faltante `haPeer` en el que está.
- Aviso suave `HA_UNTAGGED` si la descripción contiene "HA" (palabra) y el router no tiene tag.
  Hoy los pares están marcados así; el aviso empuja a taguearlos.
- Más de un par por sede: se empareja por orden de `asset_id` (caso no visto; decisión del
  builder si aparece algo mejor).

### Mínimo documentable por router

| Campo | Fuente | MikroTik simple | MikroTik HA | UniFi | Otro |
|---|---|---|---|---|---|
| Marca, Modelo | `asset_make`, `asset_model` | ✔ | ✔ | ✔ | ✔ |
| Firmware | `asset_os` | ✔ | ✔ | ✔ | ✔ |
| Compra | `asset_purchase_date` | ✔ | ✔ | ✔ | ✔ |
| IP | interfaz primaria (`interface_ip`) | ✔ | ✔ | ✔ | ✔ |
| URL | `asset_uri` | no aplica | ✔ (CNAME) | ✔ (site manager) | no aplica |

- Cada campo vacío = 1 faltante.
- UniFi: la URL solo se valida como presente, sin Probar accesos (viene del site manager de la
  nube, sin convención).
- MikroTik HA: la URL es el CNAME del router (`<cliente>-master…` / `<cliente>-backup…`, apuntan
  a no-ip). Sin convención de puerto.

### Controles automáticos del par HA

- **Probar accesos** (botón, como servidores) sobre las dos URLs: resuelve DNS y hace `GET`.
- Además de responde / no responde, devuelve la **IP resuelta** de cada CNAME.
- Error `HA_SAME_IP` si master y backup resuelven a la misma IP: el CNAME de uno no apunta a su
  router. **Cuenta en el chip** (se evalúa solo cuando se probaron los accesos).
- "No responde" no cuenta como faltante (igual que servidores).

### Ficha de redes

Fuente: `networks/read.php?client_id=X` (no archivadas). Se agrupa por `network_location_id`
(nombre de la sede vía `locations/read`, ya usado por InfraOps).

Tipos de red en la instancia (2026-12-06): LAN 132, VPN 13, WAN 9, Guest 5, Storage, Management,
Voice, Wireless. "Default" es un **nombre**, no un tipo. Para los checks de gateway/DNS cuentan como
"red de usuarios" los tipos `LAN`, `Guest`, `Wireless` y `Voice` (comparación exacta, sin
distinguir mayúsculas). `LAN_NO_DHCP` aplica solo a `LAN`. El resto (WAN, VPN, Storage,
Management, vacío) solo pasa por los checks de coherencia (máscara, gateway/DHCP dentro de la red,
superposición). *Call del diseño.*

**Faltantes** (cuentan):

| Clave | Cuándo |
|---|---|
| `net:<id>:gateway` | Red de usuarios sin `network_gateway` |
| `net:<id>:dns` | Red de usuarios sin `network_primary_dns` |
| `wan` | El cliente no tiene ninguna red tipo `WAN` ni ningún asset tipo `Modem/ONT` |

**Errores** (cuentan, mismo chip):

| Código | Cuándo |
|---|---|
| `MASK_MISMATCH` | `network_subnet` cargada y ≠ máscara del prefijo de `network` |
| `GATEWAY_OUTSIDE` | Gateway fuera del rango de `network` |
| `DHCP_OUTSIDE` | Algún extremo de `network_dhcp_range` fuera de `network` |
| `NET_OVERLAP` | Dos redes de la **misma sede** con rangos que se pisan (1 por par) |
| `IP_DUPLICATE` | Dos o más assets del cliente en la **misma sede** con la misma IP primaria (1 por IP) |

**Avisos** (no cuentan):

| Código | Cuándo |
|---|---|
| `LAN_NO_DHCP` | Red tipo LAN sin rango DHCP (puede ser intencional) |
| `RANGE_REPEATED_OTHER_SITE` | Mismo rango en sedes distintas (no es error; impide una VPN site-to-site) |

- **Sin sede** (`network_location_id` / `asset_location_id` vacío o `0`; al 2026-12-06: 65/164
  redes en 31 clientes, 408/1078 assets). La cantidad de sedes del cliente sale de
  `locations/read`:
  - Cliente con **0 o 1 sede**: lo sin sede cuenta como esa sede y se compara normal.
  - Cliente con **2+ sedes**: cada red sin sede suma el faltante `net:<id>:location` y queda
    **fuera** de `NET_OVERLAP`; los assets sin sede quedan fuera de `IP_DUPLICATE`. En la ficha
    se muestran en un grupo "Sin sede".
- `network` inválido (no parsea como CIDR IPv4) → error `CIDR_INVALID` y se saltean los cruces
  de esa red.
- `IP_DUPLICATE` usa la IP de la interfaz primaria que trae `assets/read` (todos los tipos de
  asset del cliente). Solo interfaces primarias: limitación conocida.
- Router con IP = gateway de alguna red → gateway en verde en la tabla (solo visual).

### Checklist

Toggles (`mat-button-toggle-group`). Cada ítem con su línea "↳ dónde mirar" (texto fijo).

**Por router:**

| Ítem | Opciones | Aplica a | Dónde mirar (MikroTik) |
|---|---|---|---|
| Firmware | Al día / Actualizado / Pendiente | todos | `System → Packages → Check For Updates` |
| Versión instalada | texto, si "Actualizado" | todos | — |
| Backup de config | Sí / No | todos | — |
| Usuarios VPN deshabilitados | Ninguno / Eliminados / Quedan | MikroTik | `PPP → Secrets` (filas grises) |
| NAT abiertos al mundo sin address-list | Ninguno / Hay | MikroTik | `IP → Firewall → NAT`: dstnat sin `src-address-list` |
| Ambos proveedores activos | Sí / No / 1 solo ISP | todos | `IP → Routes`: default routes activas |

En UniFi se muestra la línea "VRRP, usuarios VPN y NAT no aplican (lo gestiona el controller)".

**Por par HA (una vez por par):**

| Ítem | Opciones | Dónde mirar |
|---|---|---|
| Roles VRRP correctos | OK / Problema | `Interfaces → VRRP`, flag `R` solo en el master |
| Prioridad master > backup | OK / Problema | `Interfaces → VRRP → Priority` |
| Misma versión de RouterOS | OK / Problema | `System → Packages` en ambos |
| Script de sync sin errores | OK / Con errores / Sin script | `Log` topic `script` · `System → Scheduler` |

- "Sin script" se muestra como aviso suave (se está migrando de a poco).
- Valores negativos (Pendiente, Quedan, Hay, No, Problema, Con errores) → recordatorio de ticket
  Odoo, mismo patrón visual que los otros forms. El checklist **no** suma al chip de doc.
- Todos los ítems son obligatorios para completar la tarea, salvo "Versión instalada" que solo es
  obligatoria si se eligió "Actualizado".

## Arquitectura

### Backend

Carpeta nueva `integrations/infradoc/router-doc/`, paralela a `server-doc/`:

1. **`router-doc.rules.ts`** (funciones puras, TDD): `routerKind`, `pairHa`, `computeRouterMissing`,
   `haWarnings`.
2. **`network-doc.rules.ts`** (funciones puras, TDD): parseo CIDR/máscara, `inNetwork`, `overlaps`,
   `computeNetworkFindings(networks, assets)` → faltantes, errores, avisos por sede.
3. **`InfradocAssetsService.getNetworks(infradocClientId)`** — nuevo, `networks/read.php`.
4. **`RouterDocService.getForClient(clientId)`** — lee assets (una vez), networks y locations, arma
   el DTO.
5. **`AccessProbeService`** — se agrega `probeRouterAsset(assetId)`: toma `asset_uri` tal cual
   (con `https://` si no tiene esquema), resuelve DNS (`dns.promises.lookup`) y hace el `GET` con
   las mismas reglas (5 s, certificados autofirmados, sin redirects). Devuelve también
   `resolvedIp`. Sigue recibiendo **solo `assetId`** (sin SSRF). Se rechaza si el asset no es
   MikroTik HA.
6. **Endpoints** en `InfrastructureController`:
   - `GET /infradoc/clients/:clientId/router-doc` → `RouterDocDto`.
   - `POST /infradoc/assets/:assetId/probe-router-access` → `RouterProbeDto`.
   - Roles: los mismos que el endpoint de server-doc.

```ts
interface RouterDocDto {
  routers: RouterDocEntry[];          // routers sueltos (no HA)
  haPairs: HaPairDoc[];
  networks: NetworkSiteDoc[];         // por sede
  networkMissing: string[];           // 'net:12:dns', 'wan'
  networkErrors: NetworkFinding[];
  networkWarnings: NetworkFinding[];
}

interface RouterDocEntry {
  assetId: number; name: string;
  kind: 'mikrotik' | 'unifi' | 'other';
  make: string | null; model: string | null; firmware: string | null;
  purchaseDate: string | null; ip: string | null;
  url: string | null;                 // solo unifi / HA
  haRole?: 'master' | 'backup';
  missing: RouterDocField[];          // 'make' | 'model' | 'firmware' | 'purchase' | 'ip' | 'url' | 'haPeer'
  warnings: ('HA_UNTAGGED')[];
  infradocUrl: string;
}

interface HaPairDoc { locationId: number | null; locationName: string | null;
  master: RouterDocEntry | null; backup: RouterDocEntry | null; }

interface NetworkSiteDoc { locationId: number | null; locationName: string | null;
  networks: { id: number; name: string; type: string; cidr: string; vlan: string | null;
              subnet: string | null; gateway: string | null; dhcpRange: string | null;
              dns: string | null; gatewayIsRouter: boolean }[]; }

interface NetworkFinding { code: string; locationId: number | null;
  networkIds?: number[]; ip?: string; assetNames?: string[]; }

interface RouterProbeDto { assetId: number; reachable: boolean; ms: number | null;
  resolvedIp: string | null; error?: ProbeError; }
```

El DTO es la respuesta en vivo y **no se persiste**. `assetNames` en `IP_DUPLICATE` es solo para
mostrar.

### Payload (lo que se guarda)

`RouterMaintenancePayload` (jsonb, cambio aditivo, sin migración del log):

```ts
interface RouterEntry {
  routerId: number;
  routerName: string;
  // legado (logs viejos): firmwareUpdated, firmwareVersion, backupDone
  firmwareUpdated?: boolean;
  backupDone?: boolean;
  firmwareVersion?: string;
  // nuevo
  kind?: 'mikrotik' | 'unifi' | 'other';
  haRole?: 'master' | 'backup';
  checks?: {
    firmware: 'up_to_date' | 'updated' | 'pending';
    backup: 'yes' | 'no';
    vpnDisabledUsers?: 'none' | 'removed' | 'remaining';   // solo mikrotik
    natOpenNoAddressList?: 'none' | 'found';               // solo mikrotik
    dualIsp: 'yes' | 'no' | 'single';
  };
}

interface HaPairEntry {
  masterId: number; backupId: number;
  checks: { vrrpRoles: 'ok' | 'problem'; priority: 'ok' | 'problem';
            sameVersion: 'ok' | 'problem'; syncScript: 'ok' | 'errors' | 'none' };
  probes?: { assetId: number; reachable: boolean; sameIp: boolean }[];
}

interface RouterDocCheck {
  missing: string[];      // claves de router ('r:15:firmware') y de red ('net:12:dns', 'wan')
  errors: string[];       // 'MASK_MISMATCH:net:12', 'NET_OVERLAP:net:12-14', 'IP_DUPLICATE:loc:3', 'HA_SAME_IP:15-16'
  warnings: string[];
  checkedAt: string;
}

interface RouterMaintenancePayload {
  type: 'ROUTER_MAINTENANCE';
  router: RouterEntry[];
  haPairs?: HaPairEntry[];
  docCheck?: RouterDocCheck;
  notes?: string;
}
```

- Nunca valores técnicos de InfraDoc (IPs, CIDR, firmware, URLs). `firmwareVersion` lo tipea el
  técnico (ya existe hoy).
- `IP_DUPLICATE` guarda la sede, no la IP.
- **Etiquetas para solo lectura** (*call del diseño*): cada clave de `missing`/`errors` lleva su
  etiqueta legible en `RouterDocCheck.labels: Record<string, string>` (ej. `'net:12:dns' →
  'Cámaras · DNS'`, `'IP_DUPLICATE:loc:3' → 'IP repetida · Sede Central'`). Son nombres de red, sede
  y router, igual que `hostName` en el `docCheck` de servidores: mismo criterio de excepción
  acotada. La tarea cerrada muestra chips con esas etiquetas, sin volver a leer InfraDoc.
- **Borradores viejos** (*call del diseño*): al abrir una tarea en curso con payload legado, se
  mapea `firmwareUpdated: true → firmware: 'updated'` (+ versión) y `backupDone: true → backup:
  'yes'`; `false` queda sin elegir. Los payloads nuevos ya no escriben los campos legados.

### `doc_gap_count`

- `docGapCountOf` suma `ROUTER_MAINTENANCE`: `missing.length + errors.length` de `docCheck`.
- Mismo chip "doc incompleta · N" en la lista y mismo filtro "Doc incompleta". Sin migración.

### Frontend

En `features/technician/task-drawer/router-form/`:

- **`NetworkDocCardComponent`** — tabla por sede (mat-table no aplica: es un bloque de lectura del
  drawer; usar la misma estructura de card que `server-doc-card`), faltantes, errores, avisos.
- **`RouterDocCardComponent`** — ficha de un router suelto o de un par HA (modo par: dos filas
  master/backup, Probar accesos, error de misma IP).
- **`RouterDeviceCardComponent`** — se reemplazan las dos checkboxes por el checklist con toggles
  y la línea "dónde mirar".
- **`HaPairChecksComponent`** — controles del par.
- Modo solo lectura (tarea cerrada): solo lo guardado, como en servidores. Logs viejos (sin
  `checks`) siguen mostrándose con las checkboxes legadas en solo lectura.
- Extraer a `shared/` lo que ya se repita con `server-doc-card` (header de ficha con dot, badge,
  caret; fila `kv`; bloque de errores/avisos; indicador de probe). Es la regla de componentes
  reutilizables: refactorizar primero.
- Angular Material: `mat-button-toggle-group`, `mat-stroked-button`, `mat-icon-button`,
  `mat-form-field` para la versión.

### Textos

- Descripción por defecto de `ROUTER_MAINTENANCE` en `task-description-defaults.ts`: actualizar
  con los nuevos puntos (redes, VPN, NAT, ISP, HA).
- `docs/manual-usuario.md`: sección del mantenimiento de router.
- `docs/infradoc/api.md`: networks como consumido + convención de tags HA.

## Manejo de errores

- InfraDoc caído: las fichas muestran "No se pudo leer InfraDoc"; el checklist sigue
  funcionando y la tarea se puede cerrar. El log no guarda `docCheck`.
- `networks` o `locations` fallan pero `assets` no: ficha de routers sí, ficha de redes con
  aviso de error; `docCheck` guarda solo lo de routers.
- Una prueba de acceso falla: solo afecta a esa URL.

## Testing

- **Backend (Jest):** reglas de red con casos reales (máscara /22 con .248, gateway .11.1 en
  .10.0/24, LAN/Default duplicadas, sedes distintas con el mismo rango, CIDR inválido, DHCP con
  espacios `"a - b"`); `routerKind` (Mikrotik/MikroTik/mikrotik, Unifi/Ubiquiti); emparejado HA
  por tag y sede, `haPeer`, `HA_UNTAGGED`; `probeRouterAsset` (IP resuelta, rechazo de no-HA);
  `docGapCountOf` para router.
- **Frontend (Karma/Jasmine):** cards en sus estados; armado de `checks`, `haPairs` y `docCheck`
  en el payload; solo lectura de logs viejos.
- **Manual:** contra InfraDoc real desde el server de InfraOps; un par HA real con tags cargados.

## Decisiones cerradas (2026-12-06)

1. Ficha de redes una vez por cliente, arriba de los routers.
2. Errores de redes suman al mismo chip que los faltantes.
3. Sin serie ni garantía en el router. URL solo UniFi (site manager) y MikroTik HA (CNAME).
4. HA con VRRP de RouterOS; config sincronizada = script de sync sin errores (OK / errores / sin
   script).
5. Pool VPN y colector MikroTik → fase 2.
6. Checklist: usuarios VPN deshabilitados, NAT abiertos sin address-list, ambos ISP activos.

## Calls del diseño (a revisar)

- Tags `HA Master` / `HA Backup` en InfraDoc para armar el par (hay que cargarlos).
- WAN documentada = al menos una red `WAN` o un `Modem/ONT` por cliente (no por proveedor: InfraDoc
  no tiene forma confiable de saber cuántos proveedores hay).
- `HA_SAME_IP` cuenta en el chip.
- El checklist no suma al chip (el chip es de documentación).
- Redes de usuarios = tipos `LAN`, `Guest`, `Wireless`, `Voice` (gateway + DNS obligatorios).
- Etiquetas legibles guardadas en `docCheck.labels` para la vista de solo lectura.
- Borradores legados se mapean a los toggles nuevos.

Decidido por Leandro (2026-12-06): sin sede → regla "0/1 sede compara, 2+ sedes falta sede".

## Decisiones posteriores (2026-12-06)

- Las redes tipo **VPN** quedan fuera de `NET_OVERLAP` y `RANGE_REPEATED_OTHER_SITE` (caso Covema: el pool VPN
  192.168.16.0/24 vive dentro de VLAN STAFF). Sus chequeos propios (máscara, gateway/DHCP) sí aplican.
- Si al cerrar las redes no se pudieron leer, el `docCheck` lleva `networkUnavailable: true` y la tarea cerrada
  muestra "No se pudo leer las redes al cerrar" en vez de "sin faltantes".
- **Completar** espera a que cargue la ficha de InfraDoc (si no, se cerraría sin `docCheck` ni controles del par HA).
