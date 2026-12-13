# Odoo

## Qué lee y escribe InfraOps

Es la única integración en la que InfraOps **escribe**: abre, mueve y cierra **tickets** de Helpdesk, carga **timesheets** al completar tareas y aplica **tags** por tipo de tarea. También lee partners (para emparejar clientes por CUIT), contratos de horas y equipos.

## Qué tiene que existir

- **Un usuario bot** en Odoo con permisos sobre Helpdesk y timesheets, y una **API key** generada para ese usuario.
- Los **equipos de Helpdesk** donde se abren tickets (mantenimientos, soporte para desvíos y monitoreo, el que corresponda a vencimientos).
- Las **columnas (stages)** del kanban de esos equipos con los nombres que se configuran en InfraOps: en progreso, no realizado, hecho.
- Los **tags** de Odoo que se asignan a cada tipo de tarea.
- El **CUIT** cargado en los partners, para que se emparejen con los clientes de InfraDoc.

## Qué se carga en InfraOps

| Dato | Dónde |
|---|---|
| URL, base de datos, usuario y API key | Admin → Integraciones → Odoo |
| Equipos y nombres de columnas | Admin → Integraciones → Odoo |
| Tags por tipo de tarea | Admin → Mantenimientos → Tipos de tarea |
| Equipo y tags de monitoreo y vencimientos | Admin → Monitoreo |

## Síntoma → qué revisar

| Lo que se ve | Qué revisar |
|---|---|
| Error al probar conexión | Base de datos exacta (distingue mayúsculas) · API key vigente del usuario bot |
| El ticket no cambia de columna | El nombre de la columna en Integraciones tiene que ser **idéntico** al de Odoo |
| No se puede generar el ciclo: "tipos sin tags" | Cargar los tags en Admin → Mantenimientos → Tipos de tarea |
| Cliente sin horas en `/clients` | El partner no tiene CUIT o no tiene contrato de horas en Odoo |
