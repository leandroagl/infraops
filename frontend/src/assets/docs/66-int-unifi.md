# UniFi

## Qué lee InfraOps

Alertas de red de los sites de cada cliente: WAN caída o en failover, consola offline, dispositivos offline. Lo usan `/monitoreo` (fuente **Red**) y la ficha de routers UniFi. Solo lectura.

## Qué tiene que existir

- **API key del UniFi Site Manager** (`api.ui.com`), generada con la cuenta de ONDRA que administra las consolas de los clientes. Las consolas tienen que estar asociadas a esa cuenta para que sus sites aparezcan.
- **Controladora local (opcional):** URL de la controladora y una API key generada en ella, para leer los dispositivos de un site directamente.
- No hace falta NAT para el Site Manager: las consolas reportan a la nube de Ubiquiti.

> **A completar:** para qué casos se usa la controladora local y qué acceso necesita desde ONDRA.

## Qué se carga en InfraOps

| Dato | Dónde |
|---|---|
| API key del Site Manager (global) | Admin → Integraciones → UniFi Site Manager |
| URL + API key de la controladora local (si aplica) | Admin → Integraciones → UniFi Network — Servidor local |
| Qué sites corresponden a cada cliente | Admin → Por cliente → Sites UniFi |

## Síntoma → qué revisar

| Lo que se ve | Qué revisar |
|---|---|
| "Sin lectura de Red" en `/monitoreo` | API key vigente en Integraciones → UniFi Site Manager |
| El site del cliente no aparece para asignar | Que la consola esté asociada a la cuenta de ONDRA en el Site Manager |
| "Consola offline" | La consola del cliente perdió conexión con la nube de Ubiquiti (internet del cliente o equipo apagado) |
