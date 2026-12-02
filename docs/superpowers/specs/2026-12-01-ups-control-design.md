# Control mensual de UPS (`UPS_CONTROL`) — Diseño

Fecha: 2026-12-01
Estado: propuesto (pendiente aprobación)

## Intención y por qué

`UPS_CONTROL` ya existe como `TaskType` (enum, labels, badge, descripción de ticket
por defecto, entrada en Admin → Mantenimientos) pero **es un stub**: en el drawer está
marcado `isUnsupported`, el botón "Completar" sale deshabilitado y no hay payload.

Se implementa el control mensual preventivo de equipos UPS, apoyándose en el inventario
de InfraDoc, que desde la 26.12 ya registra los assets con **tipo UPS propio**. El valor
es hacer trazable y medible un control que hoy se hace a mano, y detectar anomalías
(batería a reemplazar, alarmas, sobrecarga, pérdida de comunicación) que ante su
aparición deben derivar en un ticket de Odoo.

## Goals

- Form de control de UPS en el drawer, una fila por asset UPS del cliente (leído en vivo
  de InfraDoc, regla 3 — sin cachear).
- 4 chequeos por unidad: estado de batería, alarmas, carga conectada, comunicación.
- Payload jsonb tipado `UpsControlPayload`.
- Anomalías expuestas como **señales de desvío booleanas** enganchadas al motor existente
  (`deviation-signals.registry`), configurables desde Admin → Mantenimientos **sin UI nueva**.
- Flujo de cierre idéntico al resto: ante anomalía se abre ticket Odoo primero
  (configurable), luego DONE / ESCALATED / NOT_DONE.

## Non-goals

- Lógica de vencimiento de batería (recambio sugerido cada ~2 años desde `battery_installed`):
  es parte de una tanda aparte de documentación/recolección, **no** de este flow.
- Sumar batería al módulo Vencimientos (`/notifications`): descartado para este flow.
- `runtime_min`: no interesa, no se usa.
- Validación de completitud de documentación del asset en InfraDoc (datos de red, accesos
  externos, etc.): problema transversal real, **sesión aparte**.

## Anti-goals

- Motor de reglas configurable *nuevo* para UPS: se reusa el existente. Si implementar esto
  obliga a inventar un segundo mecanismo de desvíos, se paró mal.
- Cachear inventario de InfraDoc en la DB de InfraOps.

## Constraints

- Angular Material de punta a punta; sin standalone salvo necesidad; patrón drawer.
- Payload jsonb, sin tabla por tipo (regla 7).
- Inventario leído en vivo de InfraDoc (regla 3).
- TDD obligatorio (back: Jest; front: Karma/Jasmine).
- Mirror de tipos: `backend/src/maintenance-logs/log-item.interface.ts` ↔
  `frontend/src/app/core/models/maintenance-log.models.ts`.

## Aproximaciones consideradas

- **A — AV-style con señales de desvío configurables (elegida).** Componente
  `ups-control-form` propio (como `av-control-form`), alimentado por los assets UPS del
  cliente desde InfraDoc; payload jsonb tipado; anomalías como señales **boolean** en
  `deviation-signals.registry`, que el panel Admin ya renderiza solo vía
  `getDeviationSignals(taskType)`. Consistente con QNAP/Veeam/Windows (que ya usan señales
  boolean) y sin UI de Admin nueva.
- **B — Lógica de desvío fija en código.** Descartada: el motor ya soporta `boolean`, y
  fijar la condición en código rompe la consistencia y le saca al equipo la posibilidad de
  configurar qué dispara ticket.
- **C — Liviano (un estado + notas por unidad).** Descartada: pierde el dato estructurado
  y casi no aprovecha InfraDoc.

Elegida: **A**.

## Diseño

### Datos de InfraDoc

El form se alimenta de los assets de tipo **UPS** del cliente. La integración ya resuelve
esto: `InfradocAssetsService.getAssets(infradocClientId)` devuelve los assets crudos con
`asset_type`, e `infrastructure.service.ts` ya construye secciones tipadas filtrando por
tipo (patrón `asset_type.trim().toLowerCase() === 'server'`, etc.). Los UPS salen filtrando
`'ups'` — **no hay que crear integración nueva**, solo una sección/lectura UPS análoga.
Como `getAssets` devuelve una fila por interfaz (un asset con 2 interfaces = 2 filas), la
lectura UPS debe deduplicar por asset igual que hace la sección de servers.

Por unidad se usan como **referencia de solo lectura** (degradan si vienen vacías):
`name`, `battery_installed` (fecha), `watts`/`va` (para juzgar sobrecarga).

### Payload

```typescript
export interface UpsUnitEntry {
  infradocAssetId: number;
  name: string;                 // valor visto al registrar (historial, no caché)
  batteryInstalled: string | null;        // ref InfraDoc, YYYY-MM-DD
  batteryState: 'ok' | 'degraded' | 'replace' | null;
  alarmsPresent: boolean | null;
  alarmsText: string | null;               // detalle si alarmsPresent
  loadState: 'ok' | 'overloaded' | null;
  commState: 'ok' | 'down' | 'not_managed' | null;  // not_managed = UPS sin red
  notes?: string;
}

export interface UpsControlPayload {
  type: 'UPS_CONTROL';
  units: UpsUnitEntry[];
  notes?: string;
}
```

Semántica de fila ok/warn/crit (guía visual del form, igual que AV):
- batería: `ok` → ok · `degraded` → warn · `replace` → crit
- alarmas: `alarmsPresent` true → crit · false → ok
- carga: `ok` → ok · `overloaded` → crit
- comunicación: `ok` → ok · `not_managed` → neutral · `down` → crit

### Señales de desvío (backend)

`backend/src/maintenance-logs/deviation-signals/ups.signals.ts`, registradas en
`deviation-signals.registry.ts` bajo `TaskType.UPS_CONTROL`, todas `valueType: 'boolean'`:

| key | label | condición |
|---|---|---|
| `anyBatteryToReplace` | Alguna UPS con batería a reemplazar | algún `batteryState === 'replace'` |
| `anyAlarmPresent` | Alguna UPS con alarma activa | algún `alarmsPresent === true` |
| `anyUpsOverloaded` | Alguna UPS sobrecargada | algún `loadState === 'overloaded'` |
| `anyUpsCommDown` | Alguna UPS sin comunicación | algún `commState === 'down'` |

`not_managed` nunca cuenta como `down` (evita falso desvío en UPS no administrables).
Cada señal devuelve `null` si ninguna unidad trae el dato (el evaluador no evalúa la regla),
siguiendo el patrón de `av.signals` / `qnap.signals`.

Al estar en el registry, aparecen automáticamente en Admin → Mantenimientos para
configurar si disparan ticket, equipo Odoo y tags — sin cambios de UI.

### Frontend

- `frontend/src/app/features/technician/task-drawer/ups-control-form/` — componente
  `UpsControlFormComponent` (no standalone), espejo estructural de `av-control-form`:
  `@Input() units` (assets UPS), `@Input() existingPayload`, `@Input() readOnly`;
  `@Output() requestComplete | requestSave | requestNotDone`.
- Quitar `UPS_CONTROL` de `isUnsupported` en `maintenance-form.component.ts` y rutear al
  nuevo form (ver cómo el drawer rutea `AV_CONTROL`).
- Controles Material: `mat-select` para batería/carga/comunicación **y alarmas** (sí/no, por
  consistencia con el coloreo semántico ok/crit del resto de las filas), `matInput` para
  `alarmsText`/notas. `appearance="outline"`, altura global 32px.
- Cliente sin assets UPS: el form muestra estado vacío, igual que `av-control-form` con cero
  licencias (no se rompe ni bloquea el cierre).
- Coloreo semántico con CSS custom properties + `[ngClass]` (sin `::ng-deep`), clases
  `mf-sel--ok/warn/crit` ya existentes.

### Descripción de ticket por defecto

Reemplazar el placeholder actual (`'Control mensual de equipos UPS.'`) en
`task-description-defaults.ts` por un texto con los puntos verificados (batería, alarmas,
carga, comunicación), siguiendo el formato de QNAP/Router + `CLOSING_NOTE`.

## Qué queda al builder

- Lectura UPS en `infrastructure.service.ts`: sección/método que filtra `getAssets` por
  `asset_type === 'ups'` y deduplica por asset (espejar la sección de servers). Exponer por
  `infrastructure.controller.ts` como hacen las licencias de AV.
- Wiring exacto del drawer para rutear `UPS_CONTROL` al nuevo form (espejar `AV_CONTROL`).
- Specs TDD back y front siguiendo los de AV (`av.signals.spec.ts`, `av-control-form.spec.ts`).
- Mantener sincronizado el mirror de tipos back/front.
