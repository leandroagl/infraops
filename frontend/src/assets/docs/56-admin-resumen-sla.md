# Resumen SLA (Admin → Automatización → **Resumen SLA**, solo ADMIN)

Configura el resumen diario que cada técnico recibe por chat de Odoo con sus tickets **vencidos** y los que **vencen hoy**
(ver la sección **Notificaciones** del manual).

- **Encendido/apagado:** se guarda al tocar el toggle. Apagado, no se envía nada.
- **Hora y días:** a qué hora (en punto o y media) y qué días se envía. Por defecto, lunes a viernes a las 9:00.
  Si InfraOps estaba caído a esa hora, el resumen sale apenas vuelve, una sola vez por día.
- **Equipos:** de qué ticketeras de Odoo se toman los tickets. Por defecto, Soporte técnico, Mantenimientos y
  Laboratorio. Sin equipos el resumen no se envía y la pantalla lo avisa.

La banda de arriba muestra el estado, el horario y la fecha del último envío. Hora, días y equipos se guardan con
**Guardar**.
