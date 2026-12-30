# Mantenimiento ESXi (Server Host)

Muestra los hosts ESXi del cliente obtenidos de InfraDoc. Para cada host se registra:
- Estado general del host
- VMs activas / pausadas / con snapshots
- Alertas de datastore
- Observaciones

## Hosts Windows y BMC

Los hosts con Windows (Hyper-V o instalado directo en el equipo) y el BMC de cada host arrancan en **Sin controlar**. Para completar la tarea, cada uno necesita:
- **Host Windows:** estado de updates y del script de reinicio.
- **BMC:** estado del hardware.
- Si no se puede revisar, marcá **No se pudo controlar** y escribí el motivo (ej. "apagado", "no tiene BMC").

Si falta alguno, al completar aparece un aviso con los nombres y los campos quedan marcados en rojo. **Guardar progreso** funciona siempre.

## Ficha InfraDoc

Arriba de cada host aparece la **Ficha InfraDoc**: lo que InfraDoc tiene documentado de ese servidor, leído en el momento. Si le falta algo, la ficha abre sola y muestra el chip **doc incompleta · N**. Si está completa, queda colapsada con el chip **doc completa**.

| Grupo | Qué se revisa |
|---|---|
| Encabezado | Marca, modelo y sistema operativo |
| Hardware | Número de serie, CPU, RAM y storage |
| Ciclo | Fecha de compra y vencimiento de garantía |
| VMware / Host | IP de la interfaz principal y URL de acceso a VMware |
| BMC | IP de la interfaz BMC (iLO / iDRAC / xClarity) y URL de acceso al BMC |
| VMs | VMs vinculadas al host en InfraDoc (campo **Host** de la VM) |

- Cada campo vacío figura como **falta**, en rojo.
- **Windows** (sin VMware): la URL de VMware no aplica. Las VMs solo se exigen si el servidor tiene el tag **Hyper-V** en InfraDoc.
- **VMs sin documentar:** si ya ejecutaste el control VMware del host, la ficha lista las VMs que corren en ESXi y no están en InfraDoc. Cada una cuenta como faltante.
- **Convención de URLs:** InfraOps reconoce cada URL por su puerto: **34x** es VMware y **69x** es BMC (pareja 344↔694, 345↔695…). El orden esperado es URL 1 = BMC y URL 2 = VMware. Si están invertidas, o el puerto BMC no es el par del de VMware, aparece un aviso amarillo. Los avisos no cuentan como faltante.
- **Probar accesos:** prueba desde el servidor de InfraOps si cada URL responde. "No responde · revisar NAT" no cuenta como faltante, pero indica que el acceso externo puede estar roto.
- **Abrir en InfraDoc** lleva directo al asset para completar lo que falta.

Al cerrar la tarea se guarda **qué faltaba** y el resultado de los accesos, no los datos de InfraDoc. Una tarea cerrada muestra la ficha tal como quedó al cerrarla.
