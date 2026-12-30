# Catálogo de señales de Monitoreo (Backups y Red) — Diseño

**Fecha:** 2026-12-09 · **Branch:** `feature/monitoring-signal-catalog`

## Intención

Admin → Automatización → Monitoreo, solapas **Backups** y **Red**, pasan a tener el mismo formato y comportamiento que
**Reglas de desvío** (`/admin/reglas-desvio`): una fila por señal con toggle, umbral en la frase, excepciones por cliente
y textos del ticket. Hoy las señales están fijas en código (`monitoring-signals.registry.ts`) y no se pueden ajustar:
un cliente con backup semanal queda siempre en "sin correr > 48 h" y no hay forma de decir "para este cliente son 170 h".
Red tiene un formulario viejo (`alerts-config`: habilitar + severidades + **ID de equipo a mano** + Guardar).

El objetivo es que un admin decida, cliente por cliente, qué es un problema real y qué es ruido, con el mismo modelo
mental que ya usa en Desvíos.

## Objetivos

1. Misma UI que Reglas de desvío, **compartida** (no copiada): fila de señal, panel de excepciones y diálogo de textos
   pasan a `shared/` y los usan Desvíos y Monitoreo.
2. **Toggle = señal activa.** Apagada, la señal no genera ítems en `/monitoreo` (misma semántica que Desvíos).
3. **"Ticket automático" por señal**, independiente del toggle, apagado por defecto.
4. **Excepciones por cliente:** otro umbral (señales numéricas) o "no aplicar".
5. **Textos del ticket por señal** (título/descripción, vacío = predeterminado), usados en ticket manual y automático.
6. **Header por fuente con equipo + tags** con selectores (fin del ID de equipo a mano en Red).

## No-objetivos (por ahora)

- Severidad editable (queda la del registry).
- "Si persiste N min" / cron más frecuente para Red (sigue diario 8 am; es el próximo paso si el auto-ticket importa).
- Señal nueva `backup.consecutive`.
- Solapa Vencimientos (tiene su propia config por tipo y funciona; se unifica después).
- Cambiar `/backups` y `/alertas` (vistas viejas, se retiran en Fase 3). `BACKUP_STALE_HOURS` sigue usándose ahí.

## Anti-objetivos

- Que Desvíos cambie de comportamiento o se rompa al extraer componentes.
- Que activar el ticket automático de una señal genere un alud de tickets por lo que ya está activo (ver Cron).
- Que Red pierda el auto-ticket que tiene hoy: la migración preserva su configuración.

## Enfoques considerados

- **A) Tablas nuevas con la forma de desvíos** (`monitoring_signal_rules` + `monitoring_signal_client_overrides`) —
  **elegido.** No toca Desvíos (ya probado), cada módulo evoluciona por su lado; el frontend se comparte.
- B) Generalizar las tablas de desvíos con columna "ámbito": un solo backend, pero migra tablas con enum `task_type`
  y claves únicas, mezcla control puntual con vigilancia continua y un bug pega en ambos.
- C) jsonb en `monitoring_source_settings`: rápido, pero excepciones sin FK (huérfanas al borrar cliente) y difícil de validar.

## Modelo de datos

**`monitoring_signal_rules`** — una fila por señal editada; sin fila = defaults del registry.
`id uuid`, `signal_key varchar UNIQUE`, `enabled bool default true`, `auto_ticket bool default false`,
`threshold_number numeric null`, `ticket_title text null`, `ticket_description text null`,
`auto_ticket_since timestamptz null` (ver Cron), `created_at`, `updated_at`.

**`monitoring_signal_client_overrides`** — `id uuid`, `signal_key`, `client_id uuid FK clients ON DELETE CASCADE`,
`enabled bool` (false = no aplicar), `threshold_number numeric null`, UNIQUE (`signal_key`, `client_id`).

**`monitoring_source_settings`** (existe): se habilita también para `NETWORK` (hoy el PATCH solo acepta `BACKUP`).

Default de señal sin fila: **activa**, sin ticket automático (a diferencia de Desvíos, donde sin fila = apagada:
en Monitoreo todas las señales ya se muestran hoy y no deben desaparecer al deployar).

## Registry

`MonitoringSignal` suma `valueType: 'number' | 'boolean'`, `defaultThreshold?: number` y `phrase?: { before, after }`
(mismo formato que el registry de desvíos). Cambios:

- `backup.stale` → numérica, default **48**, frase "Un job no corre hace más de" / "h".
- Resto de Backups y Red → booleanas.
- Vencimientos no se expone en el catálogo de esta fase.

## Backend

- `MonitoringSignalRulesService` (en `monitoring/`): `getCatalog(source)`, `upsertRule(key, dto)`,
  `createOverride/updateOverride/removeOverride`, `getEffective(source)` → por señal: config global + mapa
  `clientId → override`, con helper `resolve(signalKey, clientId) → { enabled, threshold } | null`.
- Controller `monitoring/signal-rules` solo ADMIN, endpoints espejo de `deviation-rules`
  (`GET catalog?source=`, `PUT :signalKey`, `POST :signalKey/overrides`, `PATCH/DELETE overrides/:id`).
  Rechaza `signal_key` de Vencimientos o desconocidas (400).
- **Builders** reciben la config efectiva: `buildBackupItems(statuses, rules)` usa el umbral efectivo por cliente para
  `isStale` y saltea señales apagadas para ese cliente; `buildNetworkItems(alerts, sites, rules)` saltea alertas cuya
  señal está apagada (global o para el cliente). Ítems "OK" por cliente: si todas sus señales activas están OK.
  Títulos/subtítulos con el umbral efectivo (ej. "Job sin ejecutar > 170 h").
- **Textos del ticket:** título y descripción por señal reemplazan los fijos en `createBackupTicket` y en el ticket
  UniFi (manual y automático). Corrige de paso el título fijo "Dispositivo offline" del ticket UniFi manual.
  Variables de reemplazo: las mismas que ya soporta Desvíos si aplican (`{cliente}`, etc.); si no, texto + detalle
  generado como hoy debajo.

## Cron de tickets automáticos

- **Red:** `UnifiCronService` (8 am) deja de leer `unifi_auto_config.severities`; abre ticket para alertas sin ticket
  cuya señal tiene `auto_ticket = true` y está activa para ese cliente. Equipo/tags de `monitoring_source_settings`
  (NETWORK), fallback equipo de Soporte.
  Red **sigue usando `unifi_tickets`** (clave `alertId`) para no tocar `/alertas`; solo cambia de dónde salen equipo,
  tags, textos y qué señales disparan. *(decisión mía)*
- **Backups (nuevo):** cron propio a las 7:30 (después del snapshot de las 7) que hace **lectura en vivo**
  (`getAllClientStatuses`, el mismo camino que `readItems('BACKUP')`), no el snapshot: así `backup.no_data` aparece y los
  tickets se resuelven igual que con la lectura en vivo de la bandeja. Abre ticket por el mismo camino que el manual,
  con dedupe por `monitoring_tickets.findOpen`. *(decisión mía)*
- **Sin alud — tabla `monitoring_item_first_seen`** (`item_id varchar PK`, `first_seen_at timestamptz`, `auto_ticketed_at timestamptz null`): cada corrida de
  cron (red y backups) inserta los ítems CRIT/WARN que no estaban y borra los que ya no están activos. Un ítem que se
  resuelve y vuelve a aparecer arranca con fecha nueva. El cron abre ticket solo si
  `auto_ticket_since IS NULL OR first_seen_at > auto_ticket_since`. Si Odoo falla, el ítem se reintenta en la próxima
  corrida. Igual que `monitoring_tickets`, es una excepción acotada a la regla 3 (solo ids de ítems propios). *(decisión mía)*
- **`auto_ticket_since`:** se pone en `now()` cada vez que `auto_ticket` pasa de off a on (también para las señales de Red
  migradas con NULL: si un admin las apaga y prende, a partir de ahí bloquean el backlog). *(decisión mía)*
- **Ticket cerrado con el problema todavía activo:** el cron **no abre otro** mientras el ítem siga activo sin cortarse
  (un ticket automático por incidente). Si el ítem se resuelve y reaparece, su `first_seen_at` es nuevo y vuelve a ser
  elegible. Implementación: el cron registra en `monitoring_item_first_seen` una marca `auto_ticketed_at` al crear el
  ticket y no reintenta ítems con esa marca. (Decidido por el usuario.)

## Migración

1. Crea las dos tablas.
2. Copia `unifi_auto_config`: si `enabled`, `auto_ticket = true` para cada señal de red cuya severidad UniFi esté en
   `severities` (`wan_down`, `console_offline` → `critical`; `wan_failover`, `device_offline` → `high`), con
   `auto_ticket_since = NULL` (ya estaba activo: sigue comportándose como hoy, sin bloqueo de backlog).
3. Copia `helpdesk_team_id` y `tag_ids` a `monitoring_source_settings` (`NETWORK`).
4. `unifi_auto_config` queda sin uso (no se borra en esta fase); el endpoint y `alerts-config` se borran.

## Frontend

- **Extracción a `shared/`** (refactor primero, Desvíos verde antes de seguir):
  - `SignalRuleRowComponent`: toggle, frase con umbral, badge "texto propio", botón Excepciones, editar textos, y slot
    opcional para el toggle "Ticket automático". Inputs: señal genérica; outputs: `enabledChange`, `thresholdChange`,
    `autoTicketChange`, `editTexts`, `toggleOverrides`.
  - `SignalOverridesPanelComponent` y `SignalTextsDialogComponent`: hoy llaman a `DeviationRulesService`; pasan a
    recibir un adaptador (interfaz con `createOverride/updateOverride/removeOverride/upsertTexts`) que implementa cada
    módulo.
  - Estilos: `_rules-layout.scss` sigue siendo la base.
- **Solapa Backups:** banner de equipo (selector actual) + card "Backups" con tags en el header + filas de señales.
- **Solapa Red:** igual estructura; reemplaza `alerts-config` (se borra componente, spec y service de auto-config).
- Patrón de guardado de Desvíos: cada cambio guarda al instante, indicador "Cambios guardados", revertir + snackbar en
  error, actualización local inmutable sin recargar.

## Testing

TDD: service de reglas (defaults sin fila, upsert, overrides, efectivo por cliente), builders con config (señal
apagada, override "no aplicar", umbral por cliente), cron de red y backups (auto_ticket, dedupe, sin alud), migración
de `unifi_auto_config`. Frontend: specs de los componentes shared y de ambas solapas; spec de Desvíos sigue verde.

## Docs

CLAUDE.md (sección `/admin` Monitoreo: tabs Backups/Red = catálogo de señales), `docs/manual-usuario.md`. El
auto-ticket de backups es un flujo antes manual → proponer update a la cadena de mail de automatización.

## A cargo del builder

Nombres exactos de componentes/endpoints, formato del adaptador, orden de tareas.
