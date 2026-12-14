# QNAP

Por cada NAS del cliente el drawer muestra dos bloques: la **ficha InfraDoc** y el **control mensual**.

## Ficha InfraDoc

Los datos del NAS en InfraDoc, leídos en el momento. Igual que en servidores y routers, abre sola si hay algo para corregir y muestra el chip **doc incompleta · N** (el mismo chip y el filtro "Doc incompleta" de `/tasks`).

- **Mínimo que tiene que estar cargado:** marca, modelo, serie, SO, fecha de compra, bahías, discos, capacidad útil (TB), RAID, puertos, IP, MAC, red vinculada (la interfaz principal asociada a una red de InfraDoc) y URL.
- **Error** (cuenta en el chip): más discos que bahías.
- **Discos** se carga como texto en InfraDoc: la cantidad sola (`4`) o con el tamaño (`2 x 1.8 TB`, `2x1.8TB + 2x4TB`). InfraOps cuenta los discos de ahí; si no puede interpretarlo, lo toma como faltante.
- **Capacidad bruta** (raw) se muestra como dato informativo: no es obligatoria.
- **Aviso** (no cuenta): la URL usa un puerto fuera de **808–809**.
- **Probar acceso:** el servidor de InfraOps abre la URL del NAS y dice si responde. "No responde" no cuenta como faltante (puede ser el NAT).
- Al cerrar se guarda qué faltaba y el resultado de la prueba, nunca los datos del NAS.

## Control mensual

- **Bahías, discos, capacidad útil y tipo de RAID** vienen de la ficha y no se cargan a mano.
- **Versión instalada** de firmware se precarga con el SO de la ficha InfraDoc; se puede corregir. Si actualizaste el firmware, acordate de actualizar también el SO en InfraDoc.
- **Discos con error:** se elige entre Disk 1…N (N = discos de la ficha).
- **Espacio utilizado:** el % se calcula contra la capacidad útil de la ficha.
- **Estado RAID** (OK / Degradado / Error) y **firmware** como siempre.
- Si la ficha no tiene discos o capacidad útil, aparecen los campos manuales ("Cantidad de discos", "Espacio útil") con un aviso: cargalos este mes y completá la ficha en InfraDoc.
