# Vencimientos — tipo `service_review` (revisión de Services de InfraDoc)

**Fecha:** 2026-12-16 · **Tamaño:** cambio chico · **Estado:** aprobado

## Intención

Cada Service de InfraDoc tiene una fecha de revisión (`service_review_due`): el momento de volver a revisar su
documentación, configuración y estado. Leandro las carga de a poco en InfraDoc. La idea es que la fecha termine en un
**ticket concreto** en Odoo, para que el hábito de revisar no se pierda y la automatización cierre en un accionable.

## Objetivos

- Tipo nuevo `service_review` en Vencimientos, como una fila más de `expiration_type_settings`.
- Aparece en Monitoreo → Vencimientos y abre ticket automático con la mecánica existente (cron 8:00, first-seen,
  `auto_ticket_since`, tarea `EXPIRATION_CONTROL`, campana).

## No objetivos

- Mostrar importancia/categoría del servicio en el drawer (posible después).
- Unificar los mapas de etiquetas de tipo duplicados en el front (deuda existente, aparte).

## Anti-objetivos

- Ticketear de golpe las revisiones ya vencidas al prender el tipo (lo evita `auto_ticket_since`).

## Approaches

1. **Una fila más del circuito de Vencimientos** — elegido. Reusa config, cron, dedupe y UI.
2. Módulo/cron propio de revisiones — descartado: repite lo que el paso 2 acaba de unificar.
3. Señal de Reglas de desvío — descartado: no es un control mensual de una tarea.

## Diseño

- **Back:** `ExpirationType` y `EXPIRATION_TYPES` suman `service_review`. `NotificationsService.getExpirations` lee
  además `services/read.php` (`limit: 9999`, sin `client_id`): fecha = `service_review_due`, nombre = `service_name`,
  cliente = `service_client_id`. Sin fecha o archivado (`service_archived_at`) → se saltea. Señal
  `expiration.service_review` en el registry ("Revisión de servicio próxima"). Etiqueta "Revisión de servicio" en el
  builder de Monitoreo y en `odoo.service.ts`.
- **Ciclo:** `expiration_tickets` es por tipo + id de origen + fecha, así que al marcar revisado en InfraDoc la fecha
  avanza y el próximo ciclo abre otro ticket. Sin cambios.
- **Front:** "Revisión de servicio" en `ExpirationType`, `expirationTypeLabel`, campana, fila de Admin (color propio) y
  popup (placeholder de ítem).
- **Config:** sin migración (la columna `type` no tiene CHECK). El tipo arranca apagado (default de la vista).
- **Docs:** `30-monitoreo.md`, `52-admin-monitoreo.md`, sección Services de `docs/infradoc/api.md`, CLAUDE.md
  (regla 6), propuesta de update al mail de seguimiento.

## Queda al builder

- Título del ítem en Monitoreo: se mantiene "Vence en N días" (genérico) — call propio.
- Color de la fila en Admin: token existente del design system.
