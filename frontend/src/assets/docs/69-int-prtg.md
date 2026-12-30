# PRTG

## Qué lee InfraOps

Sensores en alarma (Down, Down parcial, Warning) y estado de los probes. Lo usa `/monitoreo` (fuente **PRTG**). Solo lectura.

## Qué tiene que existir

- **Token de API** de un usuario de PRTG de **solo lectura** (no usar un administrador).
- La VM de InfraOps tiene que **llegar al puerto web de PRTG** (HTTPS) desde su red.
- El PRTG de ONDRA usa **certificado autofirmado**: la integración lo acepta (opción configurable en Integraciones).

## Qué se carga en InfraOps

| Dato | Dónde |
|---|---|
| URL de PRTG y token de API (globales) | Admin → Integraciones → PRTG |
| Qué probe corresponde a cada cliente | Admin → Por cliente → PRTG |

## Síntoma → qué revisar

| Lo que se ve | Qué revisar |
|---|---|
| "PRTG no responde" en `/monitoreo` o en la campana | Que PRTG esté arriba, que la VM de InfraOps llegue a su puerto web y que el token siga vigente |
| Las alarmas de un cliente no aparecen en `/monitoreo` | Asignar el probe al cliente en Admin → PRTG |
| Una alarma no abre ticket | Ticket automático apagado (señal o probe), sensor silenciado o reconocido en PRTG, o todavía dentro del filtro de picos |
