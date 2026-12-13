# Identificación + ficha InfraDoc en control de UPS — Diseño

Fecha: 2026-12-13
Estado: aprobado (Leandro 2026-12-13)
Branch: `feature/ups-doc-check`
Antecedentes: `2026-12-06-nas-doc-check-design.md` (mismo patrón de ficha)

## Intención y por qué

En `UPS_CONTROL`, cuando un cliente tiene más de una UPS, las cards no se distinguen: solo muestran el nombre del
asset, VA/W y fecha de batería. Además las fichas de UPS en InfraDoc están incompletas y nadie lo ve. El control
mensual ya pasa por cada UPS: que muestre quién es cada una y qué le falta a su ficha.

## Goals

- Cada card de UPS se identifica por **marca · modelo · serie · IP** (los que estén cargados).
- Ficha InfraDoc por UPS con su mínimo documentable, faltantes y aviso, dentro de la misma card.
- Reusar `docCheck`, `tasks.doc_gap_count`, chip **doc incompleta · N** y filtro "Doc incompleta".

## Non-goals

- Escribir en InfraDoc. Probar acceso (no hay URL en el mínimo). Leer la UPS por red/SNMP.

## Anti-goals

- No bloquea el cierre ni es un TaskStatus. No cachea InfraDoc (salvo `docCheck`, misma excepción acotada).
- No duplica cada UPS en dos cards (descartado el patrón NAS de card de ficha separada).

## Approaches

- **A) Una card por UPS** (elegida por Leandro): identificación en el subtítulo, ficha colapsable dentro de la card.
- B) Card de ficha separada (`ups-doc-card`) como NAS: consistente con NAS, pero cada UPS aparece dos veces.

Backend: se enriquece el endpoint existente `GET /infradoc/clients/:clientId/ups-assets` en vez de sumar uno
`ups-doc` aparte (call del diseño): el form ya lo consume y con A todo vive en la misma card; un solo request.

## Reglas

### Mínimo documentable (11 campos, vacío = 1 faltante)

| Clave | Fuente InfraDoc |
|---|---|
| `make`, `model`, `serial`, `purchaseDate` | `asset_make`, `asset_model`, `asset_serial`, `asset_purchase_date` |
| `va` (capacidad), `watts` (output), `outlets` | `asset_specs.va`, `.watts`, `.outlets` (número > 0, acepta string/coma decimal; si no parsea = falta) |
| `batteryInstalled`, `batteryReplace` | `asset_specs.battery_installed`, `.battery_replace` (YYYY-MM-DD) |
| `ip`, `mac` | interfaz primaria: `interface_ip`, `interface_mac` |

`runtime_min` no entra en el mínimo (no pedido).

### Aviso (no suma al chip)

- `BATTERY_REPLACE_DUE`: `battery_replace` cargada y ≤ hoy (call del diseño).

## Arquitectura

### Backend — `integrations/infradoc/ups-doc/`

- `ups-doc.types.ts`: `UPS_DOC_FIELDS`, tipos.
- `ups-doc.rules.ts` (puras, TDD): `computeUpsMissing`, `upsWarnings(today)`. Reusar parseo numérico de
  `nas-doc.rules.ts` (`parsePositiveNumber`) — extraer a común si hace falta.
- `getUpsAssets` devuelve el `UpsAsset` ampliado (cambio aditivo, `batteryInstalled/watts/va` siguen igual):

```ts
interface UpsAsset {
  assetId: number; name: string;
  make: string | null; model: string | null; serial: string | null; purchaseDate: string | null;
  va: number | null; watts: number | null; outlets: number | null;
  batteryInstalled: string | null; batteryReplace: string | null;
  ip: string | null; mac: string | null;
  missing: UpsDocField[];
  warnings: ('BATTERY_REPLACE_DUE')[];
  infradocUrl: string;
}
```

### Payload (`UpsControlPayload`, aditivo, sin migración)

```ts
interface UpsDocCheckEntry { assetId: number; name: string; missing: string[]; warnings: string[]; checkedAt: string; }
interface UpsControlPayload { type: 'UPS_CONTROL'; units: UpsUnitEntry[]; docCheck?: UpsDocCheckEntry[]; notes?: string; }
```

- `docCheck` guarda solo claves y nombre del asset; nunca serie, IP ni MAC.
- `docGapCountOf`: `UPS_CONTROL` → suma `missing.length`. Logs viejos sin `docCheck` → `null`.

### Frontend — `ups-control-form`

- Slot `[sub]` de `app-card-shell`: `marca · modelo · serie · IP` (omite vacíos; si no hay ninguno, nada). IP/serie
  en `var(--font-mono)`.
- Badge `doc · N` (warn) junto al de estado cuando `missing.length > 0`.
- Bloque "Ficha InfraDoc" colapsable dentro del cuerpo (cerrado por defecto): `.kv-grid` con los 11 campos,
  faltantes marcados "falta", aviso `BATTERY_REPLACE_DUE`, link "Abrir en InfraDoc".
- Badge de capacidad actual se mantiene; batería instalada pasa a mostrarse también en la ficha.
- Modelos front (`infradoc.models.ts`, `maintenance-log.models.ts`) en espejo.

## Queda para el builder

- Texto exacto de etiquetas y del aviso; estilos dentro de `_drawer-cards.scss`.
- Docs: CLAUDE.md regla 7 (párrafo UPS), `docs/infradoc/api.md` (campos que usa la ficha de UPS),
  `docs/manual-usuario.md`.
