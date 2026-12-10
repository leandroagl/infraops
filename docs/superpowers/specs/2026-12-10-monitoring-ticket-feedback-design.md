# Abrir ticket en Monitoreo: velocidad, feedback y toasts — diseño

## Por qué
"Abrir ticket" en `/monitoreo` tarda varios segundos (en el server) y no da ninguna señal: ni progreso
ni aviso al terminar. Parece que no pasó nada. Además una lectura de fuente que arrancó antes del
ticket puede llegar después y borrar el `#id` recién puesto. Los toasts del sistema son planos y se
pierden en la visual.

## Parte 1 — `perf/monitoring-ticket-lookup` (backend)
`createTicket(itemId)` valida el ítem releyendo **toda** la fuente. Se reemplaza por una búsqueda acotada:

- **BACKUP:** el id trae el cliente (`BACKUP:<clientId>:<señal>`) → se lee en vivo solo ese cliente
  (`getBackupClient`). Un Veeam en vez de todos.
- **EXPIRATION:** hoy lee InfraDoc dos veces (validar + armar el ticket). Queda una sola lectura.
- **NETWORK:** la API cloud de UniFi trae todo junto. Se guarda **en memoria del proceso** (no DB) la
  última lectura exitosa de Red; si tiene < 2 min se valida contra ella, si no se lee en vivo.
  Trade-off aceptado: si la alerta se resolvió en esos 2 min, igual se abre el ticket. Duplicados los
  sigue frenando la tabla de tickets.

No es cache de InfraDoc en DB (regla 3 intacta).

## Parte 2 — `feature/toast-shell` (frontend)
- `ToastService` + `ToastComponent` en `shared/` (no standalone): `ok | warn | error | info`, franja de
  color + fondo tintado, ícono SVG, mensaje, link opcional (`{ label, url }`, nueva pestaña) y ✕.
  Abajo a la derecha. Duraciones: ok/info 4 s, warn/error 7 s, con link 8 s.
- Migrar las ~50 llamadas a `snackBar.open`; borrar `.snack--ok` y la clase inexistente `snack-error`.
- "Abrir ticket": spinner + "Abriendo ticket…" mientras crea; al terminar toast ok
  "Ticket creado · #NNNNN ↗" (aunque el drawer se haya cerrado) o toast error.
- Carrera en `MonitoringStore`: ticket abierto localmente se recuerda con su hora; una lectura que
  arrancó antes lo re-aplica, una que arrancó después lo descarta (ya trae el ticket del backend).
- CLAUDE.md: sección "Toasts — formato único".

## Approaches considerados
- Red: (A) última lectura en memoria < 2 min — **elegido**; (B) lectura completa en vivo — exacto pero lento.
- Toast: `panelClass` por intent sobre `snackBar.open` — descartado, no permite link ni ícono;
  componente propio vía `openFromComponent` — **elegido**.
