# Estados de tarea

| Estado | Significado |
|---|---|
| **PENDIENTE** | Tarea creada, aún no iniciada |
| **EN CURSO** | El técnico guardó progreso del control (pasa solo, no hay botón para iniciar) |
| **HECHO** | Mantenimiento completado y registrado |
| **ESCALADO** | El problema se derivó a un técnico senior, en el mismo ticket de Odoo |
| **NO REALIZADO** | No se pudo concretar; requiere motivo registrado |

## Flujo de mantenimiento

1. Sin errores → **HECHO**.
2. Con un error → **primero se abre el ticket en Odoo**, siempre antes de intentar resolver o escalar.
   - Se resuelve → se cierra el ticket → **HECHO**.
   - No se puede resolver → se **escala el mismo ticket** al senior (no se crea uno nuevo) → el senior resuelve y cierra → **ESCALADO**.
3. No se pudo hacer en el mes (sin horas, cancelado) → **NO REALIZADO** con motivo (solo ADMIN y TL).

Al generar un mes nuevo, las tareas del mes anterior que quedaron **PENDIENTE** o **EN CURSO** pasan solas a **NO REALIZADO** con el motivo "Cierre automático de fin de mes".

## Chip "doc incompleta"

No es un estado: una tarea cerrada puede mostrar además el chip **doc incompleta · N** cuando a InfraDoc le faltaban datos de los equipos controlados. No bloquea el cierre. Se filtra con **Estado → Doc incompleta** en `/tasks`.
