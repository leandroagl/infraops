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

También avisa cuando **PRTG no responde** (varias lecturas seguidas fallidas). Es solo un aviso: no abre ticket.

## Resumen diario de vencimientos SLA (en Odoo)

Todos los días hábiles (por defecto, lunes a viernes a las **9:00**; un ADMIN puede cambiar la hora y los días), cada
técnico recibe en **Odoo** un resumen de sus tickets con SLA de las ticketeras de **Soporte técnico, Mantenimientos y
Laboratorio**:

- **Vencidos:** tickets abiertos asignados a vos cuyo SLA ya venció, con la fecha y hora en que venció.
- **Vencen hoy:** los que vencen antes de la medianoche, con la hora.

Cada fila abre el ticket en Odoo e indica si el SLA es de **1ª respuesta** o de **resolución**. Si un bloque tiene más
de 20 tickets, muestra los primeros 20 y cuántos más hay.

Llega como **mensaje de chat** del usuario de InfraOps en Odoo (ícono de mensajes), así que queda el historial día a
día. Si en Odoo tenés configurado recibir las notificaciones **por mail**, además te llega por mail. Si no tenés
tickets vencidos ni que venzan ese día, no te llega nada.
