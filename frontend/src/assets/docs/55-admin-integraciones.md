# Integraciones

Accesible solo para **ADMIN**. Permite configurar las credenciales y endpoints de los sistemas externos (Odoo, InfraDoc, VMware, Veeam, JetBackup, Acronis y UniFi) sin tocar el servidor. Los cambios toman efecto de inmediato.

Los sistemas se muestran como paneles colapsables en dos columnas. Cerrado, cada panel muestra el nombre, una descripción y el **badge de estado** (Conectado · Error · Sin probar — se actualiza al presionar "Probar conexión"). Hacer click en el panel lo abre para ver y editar los campos; solo puede haber un panel abierto a la vez (abrir otro cierra el anterior).

Dentro del panel abierto:
- **Botón "Probar conexión":** verifica las credenciales actuales contra el sistema externo
- **Botón "Guardar":** persiste la configuración en la base de datos (cifrada)
- **Última actualización:** fecha, hora y usuario que realizó el último cambio

## Odoo

| Campo | Descripción |
|---|---|
| URL | URL base de la instancia Odoo, con protocolo (ej: `https://<empresa>.odoo.com`) |
| Base de datos | Nombre exacto de la DB Odoo (sensible a mayúsculas) |
| Usuario | Email del usuario bot que crea tickets y timesheets |
| API Key | Clave generada en Odoo → Config → Técnico → API Keys. Dejar vacío para no modificar |
| ID Ticketera Mantenimientos | ID del equipo en Odoo donde se crean los tickets. Visible en la URL al abrir el equipo |
| Columna "En progreso" | Nombre exacto de la columna del kanban Odoo para tickets en ejecución |
| Columna "No realizado" | Nombre exacto de la columna para tareas no concretadas |
| Columna "Hecho" | Nombre exacto de la columna donde se cierran los tickets resueltos |

## InfraDoc

| Campo | Descripción |
|---|---|
| URL | Endpoint de la API de InfraDoc, incluir puerto si corresponde |
| API Key | Token de autenticación para la API de InfraDoc. Dejar vacío para no modificar |

## VMware ESXi

| Campo | Descripción |
|---|---|
| Usuario | Usuario de solo lectura en los hosts ESXi (debe existir en todos los hosts monitoreados) |
| Contraseña | Contraseña del usuario de lectura. Dejar vacío para no modificar |

## Veeam Backup & Replication

| Campo | Descripción |
|---|---|
| Usuario | Usuario de Windows agregado en Veeam B&R con rol Veeam Backup Viewer (solo lectura). Debe existir en todos los servidores Veeam monitoreados |
| Contraseña | Contraseña del usuario Veeam. Dejar vacío para no modificar |

El host y el puerto de cada servidor se cargan por cliente en Admin → Backups.

## JetBackup

| Campo | Descripción |
|---|---|
| URL del WHM | Dirección del WHM de ONDRA con el puerto (ej: `https://<servidor-whm>:2087`). No incluir la ruta de la API |
| Usuario | Usuario dueño del token en WHM. Por defecto `root` |
| API token | Token generado en WHM → Manage API Tokens. Dejar vacío para no modificar |

"Probar conexión" consulta la lista de jobs al WHM, así que verifica URL, usuario y token a la vez. Los jobs a monitorear se asignan a cada cliente en Admin → Backups.

## Acronis Cyber Protect

| Campo | Descripción |
|---|---|
| URL | URL del data center de Acronis donde está la cuenta de ONDRA |
| Client ID / Client secret | Credenciales del API client creado en la consola de Acronis. Dejar vacío para no modificar |

Los planes a monitorear se asignan a cada cliente en Admin → Backups.

## UniFi

- **UniFi Site Manager:** API key de la cuenta de ONDRA en `api.ui.com`. Los sites se asignan a cada cliente en Admin → Sites UniFi.
- **UniFi Network — Servidor local:** URL de la controladora local y su API key.

Qué tiene que existir del lado de cada sistema: ver el grupo **Integraciones y conectividad**.

> Los campos de API Key y contraseñas se muestran enmascarados (`••••••••`). Usar el ícono del ojo para revelarlos temporalmente. Al guardar con el campo vacío, la credencial guardada no se modifica.

## Sincronización InfraDoc

La sincronización es automática y no requiere intervención: cada 4 horas InfraOps actualiza el listado de clientes desde InfraDoc y, 10 minutos después, los empareja por CUIT con los partners de Odoo.

Si se acaba de agregar un cliente en InfraDoc y hace falta que aparezca en InfraOps de inmediato, se puede forzar desde **Admin → Integraciones → InfraDoc → Sincronizar ahora**. Corre ambos pasos y muestra un resumen (clientes creados, actualizados y archivados, y cuántos quedaron emparejados con Odoo).
