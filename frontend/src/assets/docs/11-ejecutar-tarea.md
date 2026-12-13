# Ejecutar una tarea

Hacer clic en una fila de `/tasks` abre el **drawer de detalle** desde la derecha. El formulario de control depende del tipo de tarea: ver el grupo **Tipos de tarea** de esta documentación.

**Flujo típico:**

1. Hacer clic en la fila de la tarea `PENDIENTE`
2. Presionar **"Iniciar"** → el estado pasa a `EN CURSO` y el ticket Odoo se marca en progreso
3. Completar el formulario de control
4. Presionar **"Guardar progreso"** (opcional, para no perder lo avanzado)
5. Presionar **"Completar tarea"** → ingresar tiempo dedicado → confirmar
6. El estado pasa a `COMPLETADO`, se cierra el ticket en Odoo y se registra el timesheet

**Reasignar una tarea:**

En el header del drawer, el selector **"Técnico"** permite asignarse la tarea o pasársela a otro técnico mientras esté activa (pendiente o en curso). Cualquier rol puede hacerlo, igual que en Odoo; el ticket de Odoo se reasigna al nuevo técnico. Si la reasignación falla, aparece un mensaje de error y el selector vuelve al técnico anterior.

**Si no se puede completar (solo ADMIN y TL):**
- Presionar **"No realizado"** → se abre un diálogo donde se debe ingresar un motivo (obligatorio)
- Al confirmar: se imputan **0:00 hs en Odoo** con el motivo como descripción y el ticket pasa al stage "No realizadas"
- El estado de la tarea queda como `NO REALIZADO` con el motivo registrado
