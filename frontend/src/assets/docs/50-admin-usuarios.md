# Panel Admin

Accesible solo para **ADMIN**.

El Panel Admin tiene un menú lateral con las secciones agrupadas por tipo. `/admin` abre en Integraciones.

| Grupo | Secciones |
|---|---|
| **Plataforma** | Integraciones (credenciales globales) |
| **Automatización** | Mantenimientos (Planificación, Tipos de tarea, Reglas de desvío), Monitoreo (Backups, Red, Vencimientos) |
| **Por cliente** | Backups, Sites UniFi |
| **Acceso** | Usuarios, Auditoría |

La gestión de tareas se hace desde `/tasks` y los vencimientos desde `/monitoreo` (fuente Vencimientos), ambas en el panel lateral, no desde el Panel Admin.

## Usuarios

Gestión de los usuarios del sistema (solo **ADMIN**).

- **Ver lista:** una card con todos los usuarios (activos e inactivos, estos atenuados): rol, si tienen perfil técnico y estado. Arriba, el resumen (total · activos · inactivos) y un buscador por nombre, email o rol. Tu propio usuario aparece marcado "vos" y sin menú.
- **Menú ⋮ de cada fila:** Editar · Activar/Desactivar · Desbloquear (solo si está bloqueado) · Cerrar sesiones (solo activos) · Resetear contraseña · Eliminar
- **Cerrar sesiones:** obliga al usuario a volver a iniciar sesión en todos sus dispositivos (por ejemplo, si perdió la notebook o dejó la sesión abierta en otra PC). También se cierran solas al desactivarlo, cambiarle el rol o resetearle la contraseña.
- **Cuenta bloqueada:** si un usuario falló 10 veces el login, su fila muestra el chip rojo **Bloqueado hasta HH:mm**. **Desbloquear** lo habilita en el momento y reinicia el escalado (el próximo bloqueo vuelve a ser de 5 minutos).
- **Nuevo usuario:** genera el usuario con contraseña temporal automática (se muestra una sola vez)
- **Editar:** cambiar nombre, rol, estado activo

## Auditoría

Admin → Acceso → **Auditoría** tiene dos tabs: **Accesos** (eventos de seguridad, solo **ADMIN**, lo que sigue) y **Tickets Odoo** (registro de los tickets que abrió InfraOps, también para TL y Coordinación: ver *Registro de tickets Odoo*).

- **Qué se registra:** logins (correctos, fallidos y cuentas bloqueadas), logout, cambios y reseteos de contraseña, alta/edición/baja/desbloqueo de usuarios, cierres de sesión forzados, reuso de una sesión ya renovada (posible robo) y cambios en Integraciones. De cada evento: fecha, quién, IP y resultado. Nunca se guardan contraseñas ni credenciales; en las ediciones solo qué campos cambiaron.
- **Resumen:** total de eventos, logins, fallidos y usuarios distintos que entraron, según los filtros.
- **IPs sospechosas:** aparece una card roja cuando una IP tuvo 3 o más logins fallidos en los últimos 10 minutos.
- **Filtros:** usuario, acción, resultado y rango de fechas. Lista paginada de a 50.
- **Exportar CSV:** descarga lo filtrado (hasta 10 000 filas).
- **Purgar:** borra los registros de más de 3, 6 o 12 meses. Pide confirmación y la purga misma queda registrada.

## Pantallas (teles)

Para mostrar el dashboard en una tele se usa un usuario con rol **Pantalla (solo dashboard)**, un usuario dedicado para la tele.

- **Sesión sin vencimiento:** a diferencia del resto (hasta 7 días, renovables con el uso), la tele no se desloguea sola, ni aunque se reinicie el navegador. Cambiarle el rol cierra su sesión: hay que volver a entrar en la tele.
- **Solo dashboard:** no ve el menú lateral, la campana ni otras pantallas; cualquier otra dirección lo devuelve al dashboard.
- **Si la sesión vence o se revoca:** la tele no salta al login. Sigue mostrando los últimos datos con una franja roja "Sesión expirada" y un botón **Iniciar sesión**. Si se corta la red o el servidor, muestra "reconectando…" y se recupera sola.
- **Revocar el acceso:** desactivar el usuario o usar **Cerrar sesiones** en Admin → Usuarios corta la sesión en todas sus teles.
- **"Cerrar sesión" en una tele** cierra solo esa tele: si el mismo usuario está en otra, sigue funcionando.

## Técnicos

El perfil de técnico se crea automáticamente al crear un usuario con rol **TECHNICIAN** o al cambiarle el rol a TECHNICIAN. No hace falta darlo de alta aparte.

Si a un técnico se le cambia el rol, conserva su perfil técnico con sus clientes asignados y su historial; si vuelve a ser TECHNICIAN, retoma el mismo perfil. Un usuario con historial como técnico no se puede eliminar: desactivalo.
