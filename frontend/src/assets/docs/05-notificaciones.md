# Notificaciones in-app

La campana, arriba en el panel lateral junto al logo, muestra las notificaciones no leídas del sistema.

## Badge

Un badge rojo con número indica cuántas notificaciones nuevas hay. Desaparece cuando todas están leídas.

## Panel de notificaciones

Hacer clic en la campana abre un panel con la lista de notificaciones pendientes. Cada notificación muestra:
- Título y descripción del evento
- Cuándo fue generada

## Acciones

- **Clic en el texto de una notificación** → abre Monitoreo filtrado en Vencimientos
- **✕ de una notificación** → la marca como leída y la elimina del panel
- **"Limpiar todo"** → marca todas como leídas de una vez

Las notificaciones se eliminan del panel inmediatamente. Si el servidor no confirma el cambio, reaparecen en el próximo ciclo de actualización.

## Actualización automática

El panel se actualiza solo cada **60 segundos** mientras la aplicación está abierta. La tele de la oficina (rol Pantalla) no tiene campana.

## Qué genera notificaciones

Hoy las notificaciones se crean cuando el cron diario genera un **ticket de vencimiento** en Odoo (licencia, garantía, dominio o certificado dentro de la ventana configurada).
