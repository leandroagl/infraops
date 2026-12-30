# Reglas de desvío — catálogo (v2)

**Fecha:** 2026-12-06 · **Branch:** `feature/deviation-rules-catalog` · **Mockup:** `docs/mockups/deviation-rules-v2.html`

## Problema

La pantalla actual (Admin → Automatización → Reglas de desvío) es un rule builder genérico sobre un catálogo
cerrado de señales definido en código:

- Hay que "crear regla" (tipo → señal → operador → umbral) para descubrir qué señales existen.
- Las booleanas piden operador `=` y umbral `Sí`, que no aportan nada.
- Equipo y tags se cargan en cada regla, aunque siempre van a Soporte y los tags son iguales por tipo.
- La tabla muestra IDs crudos de equipo y tags.
- Para cambiar un número hay que abrir un modal.

## Decisiones

| Tema | Decisión |
|---|---|
| Altas de señales | Siguen en código (registry). Desde la UI solo se configura, no se inventan señales |
| Vista | Catálogo agrupado por tipo de tarea; todas las señales del registry siempre visibles |
| Booleanas | Solo toggle. Disparan cuando la señal da `true` |
| Numéricas | Operador fijo en el registry; en la UI solo se edita el umbral, dentro de una frase |
| Equipo Odoo | Siempre Soporte: `odoo_config.supportHelpdeskTeamId` (Integraciones). Se quita de la regla |
| Tags | Por tipo de tarea; los mismos para todas las señales del tipo |
| Textos | Título y descripción por señal, editables; vacío = predeterminado (patrón de Mantenimientos). Sin timesheet: el ticket lo trabaja Soporte en Odoo |
| Excepciones | Por cliente y señal: otro umbral o "no aplicar" |
| Ticket | Sigue siendo sugerido: el drawer muestra el banner Confirmar / Descartar como hoy |
| Datos existentes | Se migran (estado, umbral, textos; tags → unión por tipo) |

## Registry (`deviation-signals.registry.ts`)

`DeviationSignal` suma campos (solo para `valueType: 'number'`):

```ts
interface DeviationSignal<TPayload> {
  key: string;
  label: string;
  valueType: 'number' | 'boolean';
  operator?: DeviationOperator;        // number: obligatorio, fijo
  phrase?: { before: string; after: string }; // number: "Espacio usado supera" [85] "%"
  defaultThreshold?: number;           // number: umbral cuando todavía no hay fila en la DB
  compute: (payload: TPayload) => number | boolean | null;
}
```

Un test del registry valida que toda señal numérica tenga `operator`, `phrase` y `defaultThreshold`.

Valores (`maxUsedSpacePct` replica la única regla numérica de prod: `≥ 90`):

| Señal | Operador | Frase | Default |
|---|---|---|---|
| `maxUsedSpacePct` | `gte` | Espacio usado llega a _ % o más | 90 |
| `maxLicenseUsagePct` | `gt` | Uso de licencias supera _ % | 95 |
| `minLicenseUsagePct` | `lt` | Uso de licencias menor a _ % | 50 |
| `totalOfflineDevices` | `gt` | Más de _ equipos sin reportar a la consola | 3 |
| `totalOutdatedDevices` | `gt` | Más de _ equipos con bases desactualizadas | 0 |

**Agregar una señal:** función en `<tipo>.signals.ts` + test, entrada en el registry. Aparece en el catálogo
apagada, con su umbral por defecto. Sin migración ni seed: la fila en `deviation_rules` se crea la primera vez que se
edita (upsert).

## Modelo de datos

**`deviation_rules`** (se mantiene, se simplifica):
`id, task_type, signal_key, enabled, threshold_number?, ticket_title?, ticket_description?, created_at, updated_at`
— UNIQUE `(task_type, signal_key)`. Se eliminan `operator`, `threshold_boolean`, `helpdesk_team_id`, `tag_ids`.

**`deviation_type_settings`** (nueva): `task_type PK, tag_ids int[] default '{}', updated_at`.

**`deviation_rule_client_overrides`** (nueva):
`id, task_type, signal_key, client_id FK clients ON DELETE CASCADE, enabled bool, threshold_number?, created_at, updated_at`
— UNIQUE `(task_type, signal_key, client_id)`. `enabled = false` → "no aplicar" para ese cliente.
Se indexa por `(task_type, signal_key)` y no por `rule_id`, igual que `deviation_rules`.

**`maintenance_deviations`:** sin cambios de esquema. Se deja de escribir `helpdesk_team_id` (queda como histórico).
`threshold_number` guarda el umbral efectivo (con excepción aplicada); `operator` se sigue grabando desde el
registry como snapshot.

## Evaluación (`MaintenanceDeviationEvaluatorService`)

Para cada señal del registry del tipo de la tarea:

1. Regla = fila de `deviation_rules` o defaults (apagada si no existe).
2. Si existe excepción para `task.clientId`: `enabled = false` la excluye para ese cliente y su `threshold_number` (si no es null) pisa el global. Una excepción nunca prende una señal apagada globalmente.
3. Si no queda habilitada → skip. `compute(payload)`; `null` → skip.
4. Booleana: dispara si `true`. Numérica: `operator` del registry contra el umbral efectivo.
5. Dedupe por `(logId, signalKey)` como hoy. El snapshot lleva tags del tipo, título y descripción.

## Ticket al confirmar (`MaintenanceDeviationsService.confirm`)

- Equipo: `supportHelpdeskTeamId` leído al confirmar. Si no está configurado → 400 "Configurá el equipo de Soporte
  en Integraciones".
- Título: `ticket_title` o default `[{tipo}] {cliente}: {señal} ({valor})`. Variables `{cliente}`, `{tipo}`,
  `{señal}`, `{valor}`, `{umbral}` se resuelven al confirmar.
- Descripción: `plainTextToHtml(ticket_description ?? default)`, sin bloque fijo extra (pedido 2026-12-06).
  Default: `Durante el control de {tipo} se detectó un desvío: {señal} ({valor}).`
- Los defaults se exponen en el catálogo (como `defaultTicketDescription` en task-config) para mostrarlos como
  placeholder.

## API (`/deviation-rules`, solo ADMIN)

| Método | Ruta | Uso |
|---|---|---|
| GET | `/deviation-rules/catalog` | Grupos por tipo: `tagIds`, `tagNames` y señales con config efectiva, defaults de texto y excepciones (con nombre de cliente) |
| PUT | `/deviation-rules/:taskType/:signalKey` | Upsert `{ enabled?, thresholdNumber?, ticketTitle?, ticketDescription? }` |
| PUT | `/deviation-rules/types/:taskType/tags` | `{ tagIds }` |
| POST | `/deviation-rules/:taskType/:signalKey/overrides` | `{ clientId, enabled, thresholdNumber? }` |
| PATCH | `/deviation-rules/overrides/:id` | `{ enabled?, thresholdNumber? }` |
| DELETE | `/deviation-rules/overrides/:id` | Quitar excepción |

Se eliminan `GET /deviation-rules`, `GET /signals`, `POST /`, `PATCH /:id`, `DELETE /:id` y sus DTOs.
Validación: señal inexistente en el registry → 400; `thresholdNumber` solo en señales numéricas.

## Frontend (Admin → Reglas de desvío)

Reemplaza `DeviationRulesComponent` + `DeviationRuleEditDialogComponent`:

- **Strip superior:** "Los tickets de desvío se abren en el equipo **{nombre}**" + link a Integraciones. Si falta el
  equipo de Soporte → aviso `--warn`.
- **Card por tipo de tarea:** header con dot de color del tipo, "N de M activas" y multi-select de tags (autosave).
- **Fila por señal:** `mat-slide-toggle`, frase con `mat-form-field` numérico inline (guarda en blur/enter),
  badge "texto propio" si tiene título o descripción, badge "N excepciones" que despliega el panel, botón ✎.
- **Panel de excepciones:** filas cliente / umbral / estado + "agregar excepción" (`mat-select` de clientes activos
  no usados todavía en esa señal + umbral + toggle "no aplicar").
- **Dialog ✎ (`DeviationTextsDialogComponent`):** título y descripción con placeholder = default, hint de variables,
  "Restaurar predeterminados". Mismo patrón que `task-edit-dialog`.
- Estado local actualizado con la respuesta del PUT, sin recargar el catálogo (regla de reactividad).
  Indicador "Cambios guardados"; error → snackbar y se revierte el valor local.
- Angular Material de punta a punta, sin `::ng-deep`, tokens de `tokens.scss`.

## Migración

Una migración TypeORM:

1. Crear `deviation_type_settings` e insertar por `task_type` la unión de `tag_ids` de sus reglas.
2. Si `odoo_config.support_helpdesk_team_id` es NULL y las reglas usan un único `helpdesk_team_id` → copiarlo ahí.
3. Crear `deviation_rule_client_overrides`.
4. Reglas booleanas con `threshold_boolean = false` → `enabled = false` (no tenían sentido).
5. Dropear `operator`, `threshold_boolean`, `helpdesk_team_id`, `tag_ids` de `deviation_rules`.
6. `down`: recrear columnas (operator desde el mapa del registry, team desde `support_helpdesk_team_id`).

**Estado de prod (2026-12-06):** 6 reglas, todas habilitadas, equipo 2. QNAP: disco con error (=Sí) y espacio ≥ 90
(tag 16). Windows: replicación, DNS, SYSVOL (=Sí, tags 62+63). Veeam: VM sin backup (=Sí, tag 64). Booleanas todas
`= Sí`, tags idénticos dentro de cada tipo y el único operador numérico coincide con el registry → **la migración
alcanza, sin pasos manuales**. Tras el deploy, solo verificar que la pantalla muestre esas 6 activas, los tags y el
equipo de Soporte.

## Tests (TDD)

- Backend: registry (campos obligatorios en numéricas), service de catálogo (defaults sin fila, upsert, validaciones,
  overrides), evaluator (excepción de umbral, "no aplicar", operador del registry, booleana), confirm (team de
  Soporte, falta de team → 400, interpolación de variables, defaults), controller (roles).
- Frontend (Karma/Jasmine): catálogo renderiza todas las señales, autosave de toggle/umbral/tags, revert en error,
  excepciones (agregar/editar/quitar), dialog de textos con restaurar.

## Docs

- `docs/manual-usuario.md`: sección Reglas de desvío.
- `CLAUDE.md`: línea de Admin → Automatización.
- No va a la cadena de mail de automatización: es una mejora de UX de algo ya automatizado.

## Fuera de alcance

- Alta de señales desde la UI (constructor genérico).
- Niveles warn/crit.
- Timesheet en el ticket de desvío.
