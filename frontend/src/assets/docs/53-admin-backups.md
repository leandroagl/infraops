# Configuración de Backups (Admin → Por cliente → **Backups**, solo ADMIN)

Define qué backups monitorea `/monitoreo` para cada cliente. Hay tres proveedores, y un mismo cliente puede tener más de uno (son ambientes distintos):

| Tipo | Qué se configura por cliente | Credenciales |
|---|---|---|
| **Veeam** | Host y puerto de cada servidor Veeam del cliente (puede tener varios) | Globales, en Admin → Integraciones → Veeam |
| **JetBackup** | Uno o más *jobs* del WHM de ONDRA | Globales, en Admin → Integraciones → JetBackup |
| **Acronis** | Uno o más *planes* (tenant + plan) de la nube de Acronis | Globales, en Admin → Integraciones → Acronis Cyber Protect |

Las configuraciones se ven en una card por proveedor (Veeam, JetBackup, Acronis), con cuántas están habilitadas. Una fila de Veeam representa un servidor del cliente (host:puerto; un cliente con dos servidores aparece en dos filas); una de JetBackup representa un job (si un cliente tiene tres jobs, aparece en tres filas); una de Acronis, un plan con su tenant. Arriba hay un resumen por proveedor y un buscador por cliente, host, job o plan. El toggle de cada fila habilita o deshabilita la configuración al instante, sin abrir el popup.

## Agregar una configuración

1. Presionar **Agregar cliente** y elegir el **Tipo de backup**.
2. Elegir el **Cliente**.
3. Según el tipo:
   - **Veeam:** completar host y puerto. Al elegir el cliente, el host se sugiere desde InfraDoc.
   - **JetBackup:** el sistema consulta al WHM y lista los jobs disponibles. Se pueden elegir varios a la vez. Los jobs que ya están asignados a algún cliente aparecen deshabilitados con la leyenda *"ya configurado (cliente)"*, así no se asignan dos veces.
   - **Acronis:** el sistema lista los planes de Acronis (tenant — plan, con la cantidad de recursos). Se pueden elegir varios; los ya asignados aparecen deshabilitados. Solo aparecen planes con corridas recientes.
4. Dejar **Habilitado** tildado y presionar **Guardar**.

> Si JetBackup todavía no está configurado en Integraciones, el selector de jobs muestra el aviso correspondiente. El job "JetBackup Config" (copia de la configuración del propio JetBackup) no aparece porque no respalda datos de clientes.

## Veeam y la tarea mensual

La tarea **Veeam Backup** del ciclo se genera para los clientes que tienen al menos un servidor Veeam cargado acá, tengan o no NAS.

Si el Veeam del cliente es viejo y no se puede leer por API, cargalo igual con **Habilitado destildado**: la tarea se genera y el control se completa a mano, y `/monitoreo` no lo consulta. Al actualizar ese Veeam, alcanza con habilitarlo.

## Editar y eliminar

- **Editar:** el tipo y el cliente no se pueden cambiar. En Veeam se editan host, puerto y habilitado; en JetBackup y Acronis solo se puede habilitar o deshabilitar el job o plan.
- **Probar conexión:** solo en filas de Veeam. Para JetBackup y Acronis se prueba la conexión una sola vez, desde Integraciones.
- **Eliminar:** quita la configuración; no borra nada en Veeam, JetBackup ni Acronis.

## Cómo se calcula el semáforo de JetBackup

Para cada job se toma la última ejecución registrada en JetBackup:

| Situación | Resultado en `/monitoreo` |
|---|---|
| Terminó correctamente | Success |
| Terminó con cualquier otro estado | Failed (se muestra el mensaje de JetBackup) |
| El job está corriendo ahora | En ejecución |
| Última ejecución hace más de 48 horas, o ninguna ejecución registrada | Desactualizado |
| Nunca se ejecutó | Sin resultado |
| El job ya no existe en el WHM | Failed, con la leyenda "El job ya no existe en JetBackup" |

> Por ahora JetBackup no distingue "Warning": cualquier ejecución que no termine bien se muestra como Failed. Esto se ajustará cuando haya un ejemplo real de ejecución parcial.

Un cliente con varios orígenes (uno o más servidores Veeam, JetBackup, Acronis) muestra los jobs agrupados por origen en el mismo detalle y su estado general es el peor de todos. Si alguno no responde, el cliente figura como desconectado, pero se siguen viendo (y alertando) los jobs de los que sí respondieron. Todos los días a las 7:00 se guarda además un snapshot del estado de cada cliente.
