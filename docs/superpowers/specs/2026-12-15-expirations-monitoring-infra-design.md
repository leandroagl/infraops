# Vencimientos sobre la infraestructura común de Monitoreo — diseño

Fecha: 2026-12-15 · Branch: `refactor/expirations-monitoring-infra` (sale de `refactor/retire-notifications-view`)

## Por qué

Vencimientos ya se ve dentro de `/monitoreo` (fuente `EXPIRATION`), pero la creación automática de tickets
sigue en un circuito paralelo al de Backups y Red:

- cron propio de las 8:00 en `ExpirationTicketsService`;
- protección del backlog propia ("pre-sembrado" de filas en `expiration_tickets` al activar un tipo);
- configuración por tipo guardada dentro del JSON de credenciales de Odoo (`odoo_config.expiration_type_configs`):
  reglas de negocio mezcladas con secretos cifrados;
- botón y endpoints "Tickets urgentes", que se usaron una sola vez al implementar el módulo para completar el
  backlog y hoy no se usan.

Sumar el próximo tipo (`service_review`, fechas de review de Services de InfraDoc) sobre este circuito agrandaría
la deuda. Este cambio lo deja listo para que ese tipo sea "una fila más".

## Objetivos

- La config por tipo vive en una tabla propia, fuera de las credenciales de Odoo.
- Los tickets automáticos de Vencimientos corren en `MonitoringAutoTicketsCron` con `monitoring_item_first_seen`,
  igual que Backups y Red.
- Se retiran el cron propio, el pre-sembrado del backlog y "Tickets urgentes" (back + front).
- **Mismo comportamiento funcional:** cada tipo abre su ticket en su propio equipo de Odoo, con sus tags, nombre,
  textos y tiempo; se sigue creando la tarea `EXPIRATION_CONTROL` y la notificación de la campana; al activar un
  tipo no se ticketea el backlog existente; los días del tipo siguen marcando a la vez cuándo se abre el ticket y
  desde cuándo Monitoreo lo muestra como warning.

## No objetivos

- Rediseñar la pantalla de Admin → Monitoreo → Vencimientos: conserva su armado (fila por tipo con toggle, días,
  equipo y lápiz). Solo pierde el botón "Tickets urgentes".
- Excepciones por cliente para Vencimientos (hoy no existen).
- El tipo `service_review` (próximo paso, aparte).
- Tile de vencimientos en el dashboard de la tele.

## Anti-objetivos

- Que el día del deploy se abra un alud de tickets por el backlog.
- Que un tipo deje de ir a su equipo o pierda su tarea `EXPIRATION_CONTROL`.

## Enfoques considerados

| Enfoque | Trade-off | Decisión |
|---|---|---|
| **A.** Extender `monitoring_signal_rules` con equipo, tags y datos de tarea, y usar el catálogo de señales en el tab | Un solo lugar de reglas para todo Monitoreo, pero la pantalla pasaría a ser la del catálogo | Descartado: Leandro prefiere conservar la pantalla actual de Vencimientos (es distinta porque el proceso es distinto) |
| **B.** Tabla propia por tipo + cron y first-seen comunes | La config de Vencimientos no comparte tabla con Backups/Red, pero sí la mecánica de tickets automáticos. Es el mismo patrón que Red, que guarda sus tickets en `unifi_tickets` | **Elegido** |
| **C.** Un solo equipo por fuente, como Backups/Red | El más simple, pero se pierde el equipo por tipo, que hoy se usa | Descartado |

## Diseño

### 1. Tabla `expiration_type_settings` (excepción acotada a la regla 3: solo config, nada de inventario)

Una fila por tipo (`type` varchar PK: `asset_warranty | certificate | domain | software`), con los mismos campos que
hoy tiene cada entrada del JSON:

`enabled` · `days_ahead` · `helpdesk_team_id` · `tag_ids int[]` · `task_name` · `ticket_description` ·
`timesheet_description` · `default_time_minutes` · **`auto_ticket_since timestamptz`** (nuevo) · `updated_at`.

- Sin fila para un tipo: apagado, `days_ahead` = `EXPIRATION_DEFAULT_THRESHOLD_DAYS` (15), sin equipo.
- `auto_ticket_since` se setea a `now()` cuando `enabled` pasa de false a true, y a `null` cuando pasa a false
  (mismo criterio que `monitoring_signal_rules.auto_ticket_since`).

**Migración:** copia cada entrada de `odoo_config.expiration_type_configs` a una fila; para los tipos que están
activos, `auto_ticket_since = now()` (momento de la migración). Después elimina esa columna. El `down`
reconstruye el JSON desde la tabla.

**Limpieza (mi decisión):** `odoo_config` también tiene `expirations_helpdesk_team_id`,
`expirations_ticket_days_ahead` y `expirations_tag_ids`, la config global anterior a la config por tipo. Solo se
leen y escriben en `IntegrationConfigService`/DTOs y en el modelo del frontend; ninguna lógica los usa. Se eliminan
en la misma migración (y de entidad, DTOs y modelo del frontend).

### 2. Servicio de config

`ExpirationSettingsService` (en `notifications/`): `getAll()` (los 4 tipos, con defaults si no hay fila) y
`save(type, entry)` (valida lo mismo que hoy valida `validateExpirationTypeConfigs` y maneja `auto_ticket_since`).
Reemplaza todas las lecturas de `expirationsTypeConfigs`:

- `ExpirationTicketsService.createTicketForItem` y `getExpirationByTaskId`;
- `OdooService.resolveTimesheetDescription`;
- `MonitoringService` (umbral por tipo para construir los ítems);
- `IntegrationConfigService` / DTOs / entidad de Odoo: se quita el campo (y su validación).

Endpoints (ADMIN, `notifications-config.controller.ts`):
- `GET /notifications/config` → lista de los 4 tipos (nuevo: el frontend hoy la saca de la config de Odoo).
- `PATCH /notifications/config/:type` → guarda y devuelve la fila del tipo.
- Se eliminan `GET urgent-preview` y `POST urgent-tickets`.

### 3. Cron unificado

`MonitoringAutoTicketsCron` suma la corrida de `EXPIRATION` a las **8:00** (misma hora que hoy). Usa
`firstSeen.sync` igual que las otras fuentes: un ítem activo (CRIT o WARN) es elegible si no tiene ticket, no fue
ticketeado por el cron, su tipo está activo **y tiene equipo**, y entró a la ventana después de
`auto_ticket_since` (`windowStartAt >= autoTicketSince`).

La elegibilidad de Vencimientos se resuelve **por tipo** (`detail.type`), no por `signalKey`: así un vencido
(`expiration.expired`) va al equipo de su tipo. Backups y Red siguen resolviendo por `signalKey` contra las reglas
de señales. El ticket se abre por el camino existente (`openTicketForItem` → `createTicketForItem`), que crea el
ticket en Odoo, la fila en `expiration_tickets`, la tarea `EXPIRATION_CONTROL` y la notificación de la campana.

Se eliminan de `ExpirationTicketsService`: el `@Cron` `createPendingExpirationTickets`, `seedBacklogForType`, las
funciones de "urgentes" y sus DTOs.

`expiration_tickets` se conserva (qué ticket y qué tarea se crearon para cada vencimiento; lo usa el drawer de la
tarea). Las filas pre-sembradas sin `odoo_ticket_id` quedan como están: `createTicketForItem` ya las reusa.

### 4. Frontend

- Admin → Monitoreo → Vencimientos: carga desde `GET /notifications/config` (no desde la config de Odoo).
  Se quitan el botón "Tickets urgentes", `UrgentTicketsDialogComponent` y los métodos del service.
- Se quita `expirationsTypeConfigs` del modelo de config de Odoo del frontend.
- Mismo estilo visual actual (formato `dr-*`); sin cambios de armado.

### 5. Docs

`52-admin-monitoreo.md` (sin "Tickets urgentes"; el cron ahora es el de Monitoreo), CLAUDE.md (regla 6: dónde vive
la config y cómo se protege el backlog; crons de Monitoreo 7:30 / 8:00 / 8:00).

## Transición del deploy

En la primera corrida después del deploy no existe `last_synced_at` para `EXPIRATION`, así que todos los ítems
activos entran con `windowStartAt = null` y **ninguno** se ticketea: no hay alud. El costo: los vencimientos que
entraron a la ventana después de la última corrida del cron viejo quedan sin ticket automático mientras sigan
activos (pocos, del orden de lo que entra en un día). **Mi decisión:** aceptarlo y, después del deploy, revisar
Monitoreo → Vencimientos con el filtro "Sin ticket" y abrirlos a mano. La alternativa (un modo de transición que
usa una vez el criterio viejo) agrega código para un solo día.

## A criterio de quien implementa

- Nombre exacto del servicio y forma de pasarle al cron la elegibilidad por tipo (por ejemplo, que
  `readActiveItems('EXPIRATION')` devuelva un resolvedor de elegibilidad junto con los ítems).
- Si `GET /notifications/config` devuelve un array o un mapa por tipo.
- Orden de los pasos, siempre con TDD (jest en backend, Karma/Jasmine en frontend).
