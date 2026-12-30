# Ficha InfraDoc en mantenimiento QNAP/NAS — Diseño

Fecha: 2026-12-06
Estado: aprobado (mockup aprobado por Leandro 2026-12-06)
Branch: `feature/nas-doc-check`
Mockup: `docs/mockups/nas-doc-check-v1.html`
Antecedentes: `2026-12-06-server-doc-check-design.md`, `2026-12-06-router-doc-check-design.md` (mismo patrón)

## Intención y por qué

Mismo objetivo que servidores y routers: el mantenimiento mensual, que ya pasa por cada NAS, muestra **en vivo** qué
le falta a la ficha de InfraDoc y empuja a completarla. Además, desde que InfraDoc trae `asset_type=NAS` con
`asset_specs` (bahías, discos, capacidad útil, RAID), esos datos dejan de cargarse a mano cada mes: cambian muy poco
y su fuente es InfraDoc. El form mensual queda para lo que sí cambia (discos con error, espacio usado, estado del
RAID, firmware).

## Goals

- Ficha InfraDoc por NAS en el drawer de `QNAP_MAINTENANCE`, con faltantes, un error de coherencia, un aviso y
  "Probar acceso".
- El form mensual toma bahías / discos / capacidad útil / tipo de RAID de InfraDoc.
- Reusar chip **doc incompleta · N**, `tasks.doc_gap_count` y filtro "Doc incompleta".

## Non-goals

- Escribir en InfraDoc (solo lectura).
- Leer la API QTS del NAS (spec 2026-06-20, no implementado; sigue fuera).
- Garantía del NAS: no se pidió.

## Anti-goals

- No es un TaskStatus ni bloquea el cierre. Si falta el dato de InfraDoc, el técnico lo carga a mano (respaldo).
- No cachea InfraDoc (regla 3) salvo lo indicado en "Payload".

## Reglas

### Mínimo documentable (14 campos, cada vacío = 1 faltante)

| Clave | Fuente |
|---|---|
| `make`, `model`, `serial`, `os`, `purchaseDate` | `asset_make`, `asset_model`, `asset_serial`, `asset_os`, `asset_purchase_date` |
| `driveBays`, `drives`, `usableTb`, `raid`, `ports` | `asset_specs.drive_bays`, `.drives`, `.usable_tb`, `.raid`, `.ports` |
| `ip`, `mac`, `network` | interfaz primaria: `interface_ip`, `interface_mac`, `interface_network_id` (vacío o `0` = falta) |
| `url` | `asset_uri` |

- `drive_bays`, `drives`, `ports`: números. `usable_tb`: número en TB (confirmado por Leandro). Un valor que no
  parsea como número > 0 cuenta como faltante.
- Red vinculada: se muestra el nombre de la red (`networks/read`, ya consumido por router-doc).

### Error (cuenta en el chip)

- `DRIVES_EXCEED_BAYS`: `drives > drive_bays` (ambos cargados).

### Aviso (no cuenta)

- `URL_PORT_CONVENTION`: `asset_uri` cargada con puerto fuera de **808–809**, o sin puerto. El rango vive en una
  sola constante `NAS_PORTS` (se va a cambiar en el futuro).

### Probar acceso

- `AccessProbeService.probeNasAsset(assetId)`: mismas reglas que servidores (GET, 5 s, certificados autofirmados,
  sin redirects). Recibe solo `assetId`; lee `asset_uri` de InfraDoc. Rechaza si el asset no es NAS
  (`asset_type` NAS o `asset_make` QNAP, igual criterio que `infrastructure.service.ts`).
- "No responde" no cuenta como faltante.

## Arquitectura

### Backend — `integrations/infradoc/nas-doc/`

1. `nas-doc.rules.ts` (puras, TDD): `parsePositiveNumber`, `computeNasMissing`, `nasErrors`, `nasWarnings`.
2. `nas-doc.types.ts`: `NAS_DOC_FIELDS`, `NasDocDto`.
3. `NasDocService.getForClient(clientId)`: assets del cliente (una lectura), filtra NAS, resuelve nombre de red.
4. Endpoints en `InfrastructureController` (mismos roles que server-doc):
   - `GET /infradoc/clients/:clientId/nas-doc` → `NasDocDto[]`
   - `POST /infradoc/assets/:assetId/probe-nas-access` → `AccessProbeDto`

```ts
interface NasDocDto {
  assetId: number; name: string;
  make: string | null; model: string | null; serial: string | null; os: string | null;
  purchaseDate: string | null;
  driveBays: number | null; drives: number | null; usableTb: number | null;
  raid: string | null; ports: number | null;
  ip: string | null; mac: string | null; networkName: string | null;
  url: string | null;
  missing: NasDocField[];
  errors: ('DRIVES_EXCEED_BAYS')[];
  warnings: ('URL_PORT_CONVENTION')[];
  infradocUrl: string;
}
```

### Payload (`QnapPayload`, cambio aditivo, sin migración)

```ts
interface QNAPSection {
  // existentes; diskCount / totalSpaceGB se siguen escribiendo
  ...
  storageSource?: 'infradoc' | 'manual';   // de dónde salieron diskCount y totalSpace
}

interface NasDocCheckEntry {
  assetId: number; hostName: string;
  missing: string[]; errors: string[]; warnings: string[];
  probe?: { reachable: boolean; ms: number | null };
  checkedAt: string;
}

interface QnapPayload { type: 'QNAP_MAINTENANCE'; qnap: QNAPSection[]; docCheck?: NasDocCheckEntry[]; notes?: string; }
```

- **Call del diseño:** `diskCount` y `totalSpaceGB` (+ `totalSpaceUnit: 'TB'`) se siguen guardando, tomados de
  InfraDoc al cerrar o del respaldo manual. Los usan las señales de desvío (`qnap.signals.ts`, % de uso) y el
  solo lectura de la tarea cerrada. Es la foto del control del mes, no inventario: excepción acotada a la regla 3,
  como `docCheck`.
- `docCheck` guarda solo claves, códigos, nombre del NAS y resultado del probe; nunca IPs, MAC, URL ni serie.
- `docGapCountOf`: `QNAP_MAINTENANCE` → suma `missing.length + errors.length` de cada entrada.

### Frontend — `features/technician/task-drawer/qnap-form/`

- `NasDocCardComponent` (nuevo): ficha por NAS sobre `shared/doc-card-shell`. Completa arranca colapsada.
  "Probar acceso" deshabilitado sin URL. Solo lectura: chips de faltantes + resultado del probe guardado.
- `QnapDeviceCardComponent` (rediseño):
  - Bloque fijo bahías / discos / útil / RAID (de InfraDoc).
  - "Discos con error": Disk 1…N con N = `drives` de InfraDoc.
  - Espacio usado (GB/TB) con % contra `usableTb`.
  - Badge `RAID <tipo>: <estado>`.
  - Sin `drives` o `usableTb` → campos manuales de respaldo ("Cantidad de discos", "Espacio útil") + aviso.
  - Se van del form "Cantidad de discos" y "Espacio total" cuando hay dato de InfraDoc.
- `QnapFormComponent`: pide `nas-doc` al abrir; Completar espera a que cargue (igual que router); arma
  `docCheck` y `storageSource`.
- Logs viejos (sin `storageSource`) se muestran como hoy en solo lectura.
- InfraDoc caído: ficha muestra "No se pudo leer InfraDoc", form en modo respaldo, se puede cerrar, sin `docCheck`.

### Textos y docs

- `task-description-defaults.ts` (QNAP): mencionar la ficha.
- `docs/manual-usuario.md`, `docs/infradoc/api.md` (convención puertos NAS 808–809), `CLAUDE.md` regla 7.

## Testing

- Backend (Jest): reglas (números como string, vacíos, `0`, `drives > bays`, puertos 807/808/809/810/sin
  puerto/sin esquema); servicio (filtro NAS, nombre de red); `probeNasAsset` (rechazo de no-NAS);
  `docGapCountOf` para QNAP.
- Frontend (Karma/Jasmine): ficha en sus estados; device card con dato de InfraDoc y con respaldo; payload con
  `docCheck`/`storageSource`; solo lectura de log viejo.
- Manual: contra InfraDoc real.

## Decisiones (2026-12-06)

1. Campos: los 14 de la tabla (pedido de Leandro).
2. URL NAS en puertos 808–809 "por ahora" → constante única.
3. Bahías/discos/útil/RAID salen del form y vienen de InfraDoc; respaldo manual si faltan.
4. `DRIVES_EXCEED_BAYS` cuenta en el chip (aprobado con el mockup).
5. "Red" = interfaz primaria vinculada a una red de InfraDoc.
