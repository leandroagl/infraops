# Panel Admin

> Esta sección aplica únicamente al rol **ADMIN**.

Acceso: barra lateral → Admin. Ruta: `/admin`.

El panel admin tiene un menú lateral con las secciones agrupadas por tipo. Al entrar abre en **Integraciones**.

| Grupo | Secciones |
|---|---|
| **Plataforma** | Integraciones |
| **Automatización** | Mantenimientos (Tipos de tarea, Reglas de desvío), Monitoreo (Backups, Red, Vencimientos) |
| **Por cliente** | Backups, Sites UniFi |
| **Acceso** | Usuarios |

## Usuarios

Gestión de usuarios internos de InfraOps. Ver sección **Gestión de usuarios** para el detalle completo.

## Integraciones

Credenciales de conexión para los sistemas integrados:

| Integración | Qué se configura |
|---|---|
| **Odoo** | URL, base de datos, usuario, API key |
| **InfraDoc** | URL, API key |
| **VMware** | Usuario y contraseña del host ESXi |
| **Veeam** | Usuario y contraseña globales del servidor Veeam |

Cada card tiene un botón **"Probar conexión"** que verifica la conectividad sin guardar. Las credenciales se almacenan cifradas en la base de datos.

En **InfraDoc**, el botón **"Sincronizar ahora"** fuerza el sync de clientes y partners de Odoo, que igual corre solo cada 4 horas.

## Mantenimientos

Dos tabs: **Tipos de tarea** y **Reglas de desvío**.

**Tipos de tarea:** configuración por tipo de tarea: nombre de la tarea en Odoo, tiempo estimado en minutos, descripción del ticket y descripción para el timesheet. Se usa al abrir tickets en Odoo desde el flujo de mantenimiento.

### Reglas de desvío (tab de Mantenimientos)

Umbrales por tipo de tarea que disparan un **ticket sugerido** cuando un control detecta un desvío. El técnico decide si confirma el ticket o lo descarta.

## Vencimientos

Configuración de la creación automática de tickets por tipo de vencimiento:

| Campo | Descripción |
|---|---|
| **Habilitado** | Si está apagado, nunca se generan tickets para ese tipo |
| **Equipo Odoo** | Equipo de helpdesk donde se crea el ticket |
| **Días de anticipación** | Cuántos días antes del vencimiento activar la creación |
| **Tags** | Tags que se agregan al ticket en Odoo |

Al activar un tipo por primera vez, no se generan tickets para vencimientos ya existentes — solo para los que aparezcan a partir de ese momento.

## Alertas

Creación automática de tickets en Odoo a partir de las alertas de red de UniFi (vista **Alertas**):

| Campo | Descripción |
|---|---|
| **Habilitar** | Activa la creación automática de tickets |
| **Severidades** | Qué severidades de alerta generan ticket |
| **Equipo Odoo** | Equipo de helpdesk donde se crea el ticket |

## Backups

Configuración de la conexión al servidor Veeam de cada cliente:

| Campo | Descripción |
|---|---|
| **Host** | IP o nombre del servidor Veeam |
| **Puerto** | Puerto de la API REST de Veeam |
| **Habilitado** | Si está desactivado, el cliente no aparece en la vista Backups |

El botón **"Probar conexión"** verifica la conectividad con el servidor Veeam del cliente sin guardar.

## Sites UniFi

Asocia uno o más sites de UniFi a cada cliente, para que sus alertas aparezcan en la vista **Alertas**. Las credenciales del controlador UniFi se configuran en Integraciones.
