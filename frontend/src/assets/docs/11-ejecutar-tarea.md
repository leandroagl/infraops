# Ejecutar una tarea

Hacer clic en una fila de `/tasks` abre el **drawer de detalle** desde la derecha. El formulario de control depende del tipo de tarea: ver el grupo **Tipos de tarea** de esta documentación.

**Flujo típico:**

1. Hacer clic en la fila de la tarea `PENDIENTE` (el ticket de Odoo ya existe desde que se generó el ciclo del mes)
2. Completar el formulario de control
3. Presionar **"Guardar progreso"** (opcional, para no perder lo avanzado) → la primera vez, la tarea pasa a `EN CURSO`
4. Presionar **"Completar mantenimiento"** (o **"Completar control"**, según el tipo) → ingresar tiempo dedicado → confirmar
5. El estado pasa a `COMPLETADO`, se cierra el ticket en Odoo y se registra el timesheet

**Si queda documentación pendiente en InfraDoc:**

En servidores, routers, NAS, UPS y Veeam, al presionar **"Completar mantenimiento"** InfraOps vuelve a leer la ficha de InfraDoc: lo que se completó con la tarea abierta ya cuenta, sin reabrirla ni perder lo cargado. Si todavía faltan datos, el popup de cierre dice cuántos y en qué equipo:

- **"Volver y completar"** cierra el popup y deja la tarea como estaba, para cargar lo que falta en InfraDoc y volver a completar.
- **"Cerrar igual"** cierra la tarea con esos datos pendientes. Se puede escribir **por qué quedó pendiente** (opcional).

**Reasignar una tarea:**

En el header del drawer, el selector **"Técnico"** permite asignarse la tarea o pasársela a otro técnico mientras esté activa (pendiente o en curso). Cualquier rol puede hacerlo, igual que en Odoo; el ticket de Odoo se reasigna al nuevo técnico. Si la reasignación falla, aparece un mensaje de error y el selector vuelve al técnico anterior.

**Si no se puede completar (solo ADMIN y TL):**
- Presionar **"No realizada"** → se abre un diálogo donde se debe ingresar un motivo (obligatorio)
- Al confirmar: se imputan **0:00 hs en Odoo** con el motivo como descripción y el ticket pasa al stage "No realizadas"
- El estado de la tarea queda como `NO REALIZADO` con el motivo registrado
