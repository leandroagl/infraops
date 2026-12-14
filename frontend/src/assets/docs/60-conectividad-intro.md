# Integraciones y conectividad

Esta guía explica **qué tiene que existir** del lado de cada sistema para que InfraOps pueda leerlo: usuarios, permisos, puertos, NAT y servicios. Sirve para entender por dónde encarar un problema de conexión, no es un paso a paso de cada producto.

## Dónde están los datos reales

- **IPs, hostnames, puertos publicados y equipos de cada cliente:** en **InfraDoc**. Esta guía nunca los repite.
- **Credenciales globales** (un usuario o token que sirve para todos los clientes): en **Admin → Integraciones**, cifradas. Solo ADMIN las ve.
- **Qué se monitorea de cada cliente** (servidor Veeam, jobs de JetBackup, plan de Acronis, sites UniFi): en **Admin → Por cliente**.

## Cómo conecta InfraOps

Todas las conexiones salen **desde el servidor de InfraOps**, en la red de ONDRA, hacia el sistema de destino. Por eso, para los equipos que están en la red de un cliente, casi siempre hacen falta tres cosas:

1. **Un nombre o IP pública** que llegue al cliente (registro DNS o IP fija).
2. **NAT** en el router del cliente desde el puerto publicado hacia el equipo interno.
3. **Firewall** (del router y del propio equipo) que permita el puerto, idealmente solo desde la **IP pública de ONDRA**.

Los servicios en la nube (Odoo, UniFi Site Manager, Acronis) y los propios de ONDRA (InfraDoc, WHM) no necesitan NAT: solo credenciales válidas.

## Cómo leer cada página

| Sección | Qué dice |
|---|---|
| Qué lee InfraOps | Para qué se conecta |
| Qué tiene que existir | Usuario y permisos, puerto, NAT, servicio, versión |
| Qué se carga en InfraOps | En qué pantalla va cada dato |
| Síntoma → qué revisar | Lo primero que hay que mirar según el error que se ve |

Además de la conexión, InfraOps depende de que **InfraDoc esté bien cargado** (tipos de asset, URLs, tags). Ver la página **InfraDoc**.
