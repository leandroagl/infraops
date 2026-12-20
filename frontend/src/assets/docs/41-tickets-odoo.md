# Registro de tickets Odoo

Lista de **todos los tickets que InfraOps abrió en Odoo**, desde cualquier pantalla: Admin → Acceso → **Auditoría**,
tab **Tickets Odoo**. La ven **ADMIN**, **TL** y **Coordinación** (TL y Coordinación solo ven esta tab de Admin).

Sirve para saber qué abrió InfraOps, de dónde salió y quién lo abrió. El estado y el seguimiento del ticket siguen en
Odoo: el número de ticket abre Odoo en otra pestaña.

## Qué aparece

| Origen | Cuándo se registra |
|---|---|
| **Tarea** | Al crear una tarea a mano con ticket |
| **Ciclo** | Al generar el ciclo del mes (queda a nombre de quien lo generó) |
| **Desvío** | Al confirmar un desvío en una tarea |
| **Backups** / **Red** / **PRTG** | Al abrir un ticket desde Monitoreo, a mano o automático |
| **Vencimientos** | Al abrir un ticket por un vencimiento, a mano o automático |

De cada ticket: hora, número, origen, cliente, título y **quién lo abrió**:

- **Nombre de la persona:** lo abrió alguien desde InfraOps.
- **Automático:** lo abrió la creación automática de Monitoreo (Backups, Red, Vencimientos, PRTG).
- **Sin dato:** ticket anterior a este registro; en ese momento no se guardaba quién lo abría.

## Cómo se usa

- **Resumen:** total de tickets, automáticos y manuales según los filtros, y un chip por origen. Click en un chip
  filtra por ese origen; otro click lo quita.
- **Filtros:** origen, cliente, apertura (automática o manual), abierto por y rango de fechas. Por defecto muestra
  el mes en curso.
- **Lista:** agrupada por día, del más reciente al más viejo, paginada de a 50.
- **Exportar CSV:** descarga lo filtrado.

El registro no se purga: queda todo el historial.
