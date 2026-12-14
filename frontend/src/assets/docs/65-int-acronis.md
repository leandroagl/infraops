# Acronis Cyber Protect Cloud

## Qué lee InfraOps

Los planes de protección de cada cliente y el resultado de sus últimas ejecuciones, desde la **API de Acronis Cyber Protect Cloud**. Lo usa `/monitoreo`. Solo lectura.

## Qué tiene que existir

- **Un API client** creado en la consola de administración de Acronis (cuenta de partner de ONDRA), que da un **client ID** y un **client secret**, con acceso a los tenants de los clientes.
- La **URL del data center** de Acronis donde está la cuenta.
- No hace falta NAT ni nada del lado del cliente: es un servicio en la nube.

> **A completar:** rol o alcance exacto que se le da al API client en Acronis.

## Qué se carga en InfraOps

| Dato | Dónde |
|---|---|
| URL del data center, client ID y client secret (globales) | Admin → Integraciones → Acronis Cyber Protect |
| Qué plan (tenant + plan) corresponde a cada cliente | Admin → Por cliente → Backups (tipo Acronis) |

## Síntoma → qué revisar

| Lo que se ve | Qué revisar |
|---|---|
| Error al obtener token | Client ID y secret vigentes · URL del data center correcta |
| El plan del cliente no aparece | Que el API client tenga acceso a ese tenant · que el plan tenga al menos una ejecución |
