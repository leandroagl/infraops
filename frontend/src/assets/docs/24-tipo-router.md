# Router

Hay una tarea de router por cliente. El drawer tiene, de arriba hacia abajo: la ficha de redes del cliente, las fichas de los routers (y del par HA si hay), los controles del par y el checklist de cada router.

## Ficha de redes del cliente

Las redes que el cliente tiene cargadas en InfraDoc, leídas en el momento y agrupadas por **sede**. Igual que la ficha de servidores, abre sola si hay algo para corregir y muestra el chip **doc incompleta · N**.

- **Faltantes (rojo, cuentan):** gateway o DNS vacío en redes de usuarios (tipo LAN, Guest, Wireless o Voice); el cliente no tiene ninguna red tipo **WAN** ni ningún equipo **Modem/ONT**; en clientes con 2 o más sedes, una red sin sede.
- **Errores (rojo, cuentan):** máscara que no coincide con el CIDR · gateway o rango DHCP fuera de la red · CIDR inválido · dos redes de la **misma sede** que se pisan · dos equipos de la misma sede con la **misma IP**.
- **Avisos (amarillo, no cuentan):** red LAN sin DHCP (puede ser intencional) · el mismo rango en dos sedes distintas (no es error, pero impide una VPN site-to-site).
- El gateway sale en **verde** cuando es la IP de un router del cliente.
- Las redes tipo **VPN** no cuentan como superpuestas: en MikroTik el pool de la VPN vive dentro del rango de la LAN a propósito.

## Ficha InfraDoc de cada router

| Tipo | Qué se revisa |
|---|---|
| Todos | Marca, modelo, firmware (campo SO), fecha de compra, IP |
| UniFi | Además, la URL del **site** (site manager) |
| Par HA MikroTik | Además, la URL (**CNAME**) de cada router |

Serie y garantía del router no se piden.

## Par HA MikroTik

Para que InfraOps reconozca un par HA hay que cargar en InfraDoc el tag **`HA Master`** en uno y **`HA Backup`** en el otro, en la misma sede. Si un router dice "HA" en la descripción pero no tiene el tag, aparece un aviso para taguearlo. Si falta uno de los dos, el que está muestra el faltante **Par HA**.

- **Probar accesos** prueba los dos CNAME desde el servidor de InfraOps y muestra si responden y a qué IP resuelven.
- Si **master y backup resuelven a la misma IP**, es un error (el CNAME de uno no apunta a su router) y suma al chip.
- Controles del par: roles VRRP correctos, prioridad del master mayor que la del backup, misma versión de RouterOS y script de sync sin errores. "Sin script" es solo un aviso.

## Checklist por router

| Ítem | Opciones | Aplica a |
|---|---|---|
| Firmware | Al día / Actualizado / Pendiente (si es "Actualizado", pide la versión) | todos |
| Backup de config | Sí / No | todos |
| Usuarios VPN deshabilitados | Ninguno / Eliminados / Quedan | MikroTik |
| NAT abiertos al mundo sin address-list | Ninguno / Hay | MikroTik |
| Ambos proveedores activos | Sí / No / 1 solo ISP | todos |

- En MikroTik cada ítem tiene la línea **↳ dónde mirar** en Winbox (por ejemplo `PPP → Secrets` para los usuarios VPN).
- En UniFi, VRRP, usuarios VPN y NAT no aplican porque los gestiona el controller.
- Una respuesta negativa (Pendiente, Quedan, Hay, No, Problema, Con errores) muestra el recordatorio de **abrir el ticket en Odoo antes de resolver o escalar**.
- Para **completar** la tarea hay que responder todos los ítems. **Guardar** no exige nada.
- El checklist no suma al chip de documentación: el chip es solo de InfraDoc.

Al cerrar la tarea se guarda **qué faltaba** y qué errores había (con los nombres de las redes, sedes y equipos), no las IPs ni los datos de InfraDoc. Si InfraDoc no respondía, la tarea se puede cerrar igual, sin ficha.
