# Monitoreo — ajustes de diseño post fase 1

**Fecha:** 2026-12-08 · **Branch:** `feature/monitoring` · **Tamaño:** cambio chico (varios ajustes acotados)

## Intención
Pulir `/monitoreo` tras la primera revisión visual de Leandro: que no muestre clientes que ya no lo son,
que se vea igual que el resto del sistema, y que su configuración viva en Admin como los demás módulos.

## Cambios aprobados
1. **Clientes archivados:** en las 3 fuentes (Backups, Red, Vencimientos) se descartan ítems cuyo cliente
   no está activo o no está vinculado en InfraOps (`clients.isActive = true`). Caso real: Ecovalores (lead archivado)
   aparecía por Vencimientos porque ese builder no filtraba.
2. **Toolbar de filtros:** mismo estilo que el `filter-bar` de Schedules → Configuración.
3. **KPIs:** se eliminan "Próximos" y "Clientes OK". El modo "Próximos" del toggle y la nota al pie se mantienen.
4. **Drawer:** header con el patrón del `task-drawer` de Mis Tareas (fila 1: ícono + cliente + cerrar; fila 2:
   badges de fuente, estado y link al ticket Odoo). Bloque de jobs idéntico al drawer de `/backups`.
5. **Botón de configuración:** `mat-icon-button` solo con ícono (como `/backups`), navega a `/admin/monitoreo`.
   Se elimina el panel de config embebido en `/monitoreo`.
6. **Admin → Monitoreo** (grupo Automatización), con tabs:
   - Backups: ruta del ticket (equipo + tags) — el contenido actual de `monitoring-config`.
   - Red: el contenido actual de Admin → Alertas.
   - Vencimientos: el contenido actual de Admin → Vencimientos.
   Salen del menú "Vencimientos" y "Alertas"; `/admin/alertas` y `/admin/vencimientos` redirigen a `/admin/monitoreo`.
   Admin → Backups y Sites UniFi quedan en "Por cliente".

## Approaches (punto 6)
- **A (elegida):** Admin → Monitoreo solo con reglas de ticket/alerta por fuente; los mapeos por cliente quedan en "Por cliente".
- **B (descartada):** mover también Backups por cliente y Sites UniFi — todo en un lugar, pero tabs pesados y mezcla reglas con mapeos.

## Verificado (sin cambios)
La vista ya respeta la config: Backups solo clientes con fuente habilitada; Red solo sites habilitados y ticket con
equipo/tags de Alertas; Vencimientos usa días por tipo y equipo/tags por tipo. "Habilitado" y severidades solo
gobiernan tickets automáticos, no ocultan ítems.

## No-objetivos
Retirar `/backups`, `/alertas`, `/notifications` (fase 3). Cambiar backend de config.

## Queda al builder
Reutilizar `AlertsConfigComponent` y `NotificationsConfigComponent` dentro de los tabs (no duplicar), mover
`MonitoringConfigComponent` al módulo admin. Actualizar manual de usuario y CLAUDE.md.
