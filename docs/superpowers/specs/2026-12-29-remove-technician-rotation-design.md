# Quitar la rotación automática de técnicos

**Fecha:** 2026-12-29 · **Estado:** aprobado por Leandro · **Branch:** `refactor/remove-technician-rotation`

## Por qué

La rotación (repartir los clientes entre los técnicos al generar el ciclo) nunca se activó y no se piensa usar.
Repartía entre todos los que tienen perfil técnico, sin mirar el rol ni las asignaciones hechas a mano.

## Qué se quita

- Botón "Rotación" y su popup en Admin → Mantenimientos → Planificación.
- `GET/PUT /schedules/rotation` y `GET /schedules/rotation/preview`.
- `applyRotationIfNeeded` y el chequeo de ciclo ya empezado, que solo servía para no rotar dos veces.
- Tabla `rotation_config` y su enum, con migración reversible (el `down` recrea la tabla vacía; sin fila = inactiva).

## Qué no cambia

Grupo bimestral, técnico por cliente, generación del ciclo y reasignación desde el drawer.

## Alternativas

- **Ocultar solo el botón:** descartada, quedaba código capaz de reasignar clientes sin que se vea.
- **Rotar solo entre usuarios con rol Técnico:** descartada, no se usa.

## Verificación

Tests de backend y frontend, build de ambos y `npm run migration:check` sin drift.
