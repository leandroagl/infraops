# Asignación de técnicos

> Esta sección aplica a roles **TL** y **ADMIN**.

## Técnico por defecto

Cada cliente tiene un técnico asignado, que es quien recibe sus tareas al generar el ciclo del mes. Se define en **Admin → Automatización → Mantenimientos → Planificación** (solo ADMIN), junto con el grupo bimestral del cliente. Un cliente con grupo pero sin técnico bloquea la generación del ciclo.

La **rotación** (botón del header de Planificación) redistribuye los clientes entre los técnicos de forma equilibrada en cada generación.

## Reasignar una tarea

1. Abrir el drawer de la tarea (clic en la fila de `/tasks`).
2. En el selector **Técnico** del header, elegir el nuevo técnico.
3. El cambio es inmediato y el ticket de Odoo se reasigna al nuevo técnico.

Cualquier rol puede asignarse o reasignar una tarea mientras esté activa (pendiente o en curso), igual que en Odoo.

## Perfiles de técnico

El perfil de técnico se crea automáticamente al crear un usuario con rol **TECHNICIAN** o al cambiarle el rol a TECHNICIAN (Admin → Acceso → Usuarios). No hace falta darlo de alta aparte.

Si a un técnico se le cambia el rol, conserva su perfil técnico con sus clientes asignados y su historial; si vuelve a ser TECHNICIAN, retoma el mismo perfil. Un usuario con historial como técnico no se puede eliminar: desactivalo.
