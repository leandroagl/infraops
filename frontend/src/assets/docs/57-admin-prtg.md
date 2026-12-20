# PRTG (Admin)

## PRTG (Admin → Por cliente → **PRTG**, solo ADMIN)

Define a qué cliente pertenece cada **probe** de PRTG y cuáles sensores están silenciados. Las credenciales (URL y token) se cargan en Admin → Integraciones.

- **Probe ↔ cliente:** cada cliente puede tener uno o más probes, elegidos de la lista que devuelve PRTG. Un probe pertenece a un solo cliente. Las alarmas de un probe sin asignar aparecen en Monitoreo como "Sin cliente" y nunca abren ticket.
- **Ticket automático (por probe):** viene **apagado**. Con todo apagado, la fuente solo muestra y permite "Abrir ticket" a mano. Se prende cuando ya se ajustaron los umbrales en PRTG y se vio el ruido. Lo que ya estaba en alarma al prenderlo no genera ticket.
- **Sensores silenciados:** listado de los sensores que se silenciaron desde Monitoreo (quién, cuándo y motivo). "Quitar silencio" los vuelve a la normalidad.

Las señales (toggle, textos, minutos de filtro de picos) se configuran en Admin → Monitoreo → PRTG.
