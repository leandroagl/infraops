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
- **Menú ⋮ de cada fila:** Editar · Activar/Desactivar · Desbloquear (solo si está bloqueado) · Resetear contraseña · Eliminar
- **Cuenta bloqueada:** si un usuario falló 10 veces el login, su fila muestra el chip rojo **Bloqueado hasta HH:mm**. **Desbloquear** lo habilita en el momento y reinicia el escalado (el próximo bloqueo vuelve a ser de 5 minutos).
- **Nuevo usuario:** genera el usuario con contraseña temporal automática (se muestra una sola vez)
- **Editar:** cambiar nombre, rol, estado activo

## Auditoría

Registro de eventos de seguridad (solo **ADMIN**): Admin → Acceso → **Auditoría**.

- **Qué se registra:** logins (correctos, fallidos y cuentas bloqueadas), logout, cambios y reseteos de contraseña, alta/edición/baja/desbloqueo de usuarios y cambios en Integraciones. De cada evento: fecha, quién, IP y resultado. Nunca se guardan contraseñas ni credenciales; en las ediciones solo qué campos cambiaron.
- **Resumen:** total de eventos, logins, fallidos y usuarios distintos que entraron, según los filtros.
- **IPs sospechosas:** aparece una card roja cuando una IP tuvo 3 o más logins fallidos en los últimos 10 minutos.
- **Filtros:** usuario, acción, resultado y rango de fechas. Lista paginada de a 50.
- **Exportar CSV:** descarga lo filtrado (hasta 10 000 filas).
- **Purgar:** borra los registros de más de 3, 6 o 12 meses. Pide confirmación y la purga misma queda registrada.

## Pantallas (teles)

Para mostrar el dashboard en una tele se usa un usuario con rol **Pantalla (solo dashboard)**, un usuario dedicado para la tele.

- **Sesión de 365 días:** a diferencia del resto (24 h), la tele no se desloguea sola. El rol nuevo aplica desde el próximo login: después de cambiarle el rol, cerrá sesión en la tele y volvé a entrar.
- **Solo dashboard:** no ve el menú lateral, la campana ni otras pantallas; cualquier otra dirección lo devuelve al dashboard.
- **Si la sesión vence o se revoca:** la tele no salta al login. Sigue mostrando los últimos datos con una franja roja "Sesión expirada" y un botón **Iniciar sesión**. Si se corta la red o el servidor, muestra "reconectando…" y se recupera sola.
- **Revocar el acceso:** desactivar el usuario en Admin → Usuarios corta la sesión de inmediato.
- **Ojo con "Cerrar sesión":** cierra la sesión del usuario en **todos** los dispositivos. Si el mismo usuario está en dos teles, cerrar sesión en una deja la otra con "Sesión expirada".

## Técnicos

El perfil de técnico se crea automáticamente al crear un usuario con rol **TECHNICIAN** o al cambiarle el rol a TECHNICIAN. No hace falta darlo de alta aparte.

Si a un técnico se le cambia el rol, conserva su perfil técnico con sus clientes asignados y su historial; si vuelve a ser TECHNICIAN, retoma el mismo perfil. Un usuario con historial como técnico no se puede eliminar: desactivalo.
