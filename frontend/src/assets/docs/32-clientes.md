# Clientes

Accesible para todos los roles.

## Lista de clientes

Muestra los clientes activos con sus servicios, las horas del abono del mes y lo que necesita atención. Arriba se elige el mes, se busca por nombre y se filtra por servicio. Los filtros se conservan al cambiar de mes.

### Horas del mes

Cada cliente muestra horas **contratadas**, **usadas** y **disponibles**. El estado compara lo usado con lo que se espera **a esa altura del mes**: el día 15, por ejemplo, se espera alrededor de la mitad de lo contratado. En un mes cerrado se compara contra el total.

| Estado | Cuándo |
|---|---|
| **Sin actividad** (rojo) | 0 horas y ya pasó el día 10 |
| **Uso bajo** (celeste) | Menos del 60 % de lo esperado a esa fecha |
| **Normal** (verde) | Acorde a lo esperado. Hasta el día 10, 0 horas también es normal |
| **Excedente** (amarillo) | Más horas usadas que contratadas |

Los números de arriba cuentan clientes por estado. Hacer clic en uno filtra la lista; otro clic quita el filtro.

Cuando no hay horas para mostrar, el texto dice por qué:

- **Sin abono de horas:** el cliente no tiene contrato de horas en Odoo.
- **Sin datos de horas:** no se guardaron las horas de ese mes cerrado.
- **Odoo no responde:** no se pudieron leer. No significa que el cliente no tenga abono.

### Atención

- **crít.:** alertas críticas activas en Monitoreo.
- **pend.:** mantenimientos del mes elegido sin cerrar.
- **Al día:** no hay ninguna de las dos cosas.
- **—:** todavía se está leyendo o alguna fuente no respondió, así que no se puede asegurar que esté al día.

## Detalle del cliente

Un clic en la fila abre el panel de la derecha. Con **↑** y **↓** se pasa de un cliente a otro y con **Esc** se cierra.

- **Tickets abiertos:** los de Odoo en este momento, del cliente y de sus contactos, de todos los equipos. Los que no son de Soporte llevan el nombre del equipo, por ejemplo Laboratorio. Los que tienen el SLA vencido van primero.
- **Cerrados en el mes en curso:** con las horas cargadas en cada uno. No cambian al elegir otro mes en la lista. Incluye los cancelados.
- **Alertas activas:** las de Monitoreo. Un clic abre Monitoreo filtrado por el cliente.
- **Mantenimientos del mes:** los del mes elegido, con técnico y estado. Un clic abre Mis tareas filtrado por el cliente.

Los tickets de mantenimientos también aparecen entre los tickets de Odoo. Un clic en cualquier ticket lo abre en Odoo.

Si aparece **Cliente sin vincular a Odoo**, InfraOps no encontró su contacto en Odoo: avisar a un administrador.
