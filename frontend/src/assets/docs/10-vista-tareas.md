# Vista de tareas (ciclo mensual)

Accesible para todos los roles. La vista es única para técnicos, coordinadores y administradores; el comportamiento varía según el rol.

Esta vista reemplaza las vistas separadas de "Panel Admin → Tareas" y "Vista Técnico" del modelo anterior. La ruta es `/tasks`.

## Navegación por ciclo

La vista muestra las tareas de un **mes calendario** (ciclo). El mes activo por defecto es el mes actual.

Las flechas `[< Agosto 2026 >]` en la barra superior permiten navegar a meses anteriores o futuros. Los meses pasados se muestran en modo **solo lectura** con un banner indicador.

## Generar el ciclo del mes (ADMIN / TL)

Si el mes en curso todavía no se generó, ADMIN y TL ven debajo de la barra un banner **"&lt;Mes&gt; todavía no se generó"** con el grupo del mes, los chequeos que bloquean (clientes sin técnico, tipos sin tags de Odoo) y el botón **Generar &lt;mes&gt;**. Al generar, la tabla se recarga con las tareas nuevas y el banner desaparece. Al ADMIN el banner le suma **Ver planificación** (Admin → Mantenimientos → Planificación). Es la misma generación que la de Admin, incluido el cierre automático del mes anterior.

## KPIs y filtros

Encima de la tabla hay una tira de indicadores con cuatro bloques:

| KPI | Qué muestra |
|---|---|
| **Asignadas** | Total de tareas en el ciclo (o del técnico filtrado) |
| **En curso** | Tareas con estado EN CURSO |
| **Pendientes** | Tareas con estado PENDIENTE |
| **Completadas** | Tareas con estado HECHO |

A la derecha: **barra de avance del ciclo** (completadas / total) y badge "Ciclo abierto / Ciclo cerrado".

Los filtros están integrados en la misma barra:

- **Cliente:** select con todos los clientes activos
- **Tipo de tarea:** select (Servidores, Dominio Windows, QNAP, Veeam, Routers, etc.)
- **Estado:** select (Pendiente, En progreso, Hecho, Escalado, No realizado, **Doc incompleta**). "Doc incompleta" muestra las tareas de servidores cerradas con faltantes de documentación en InfraDoc
- **Técnico:** select con todos los técnicos activos

Los filtros se combinan. El botón **"Limpiar"** (aparece cuando hay al menos un filtro activo) restablece todos a la vez.

Los filtros **se recuerdan**: al salir de `/tasks` y volver (o recargar la página) siguen aplicados, en ese navegador. "Limpiar" también borra lo recordado. El mes no se recuerda: la vista siempre abre en el mes en curso.

## Tabla de tareas

Las tareas están **agrupadas por cliente**. Cada grupo muestra:

- **Header de grupo:** nombre del cliente · conteo de tareas · barra de progreso `completadas/total`. Un click en el header **colapsa o expande** las tareas de ese cliente
- **Filas de tarea** con columnas: Tipo · Técnico · Estado · Ticket Odoo · Notas
- Los clientes se ordenan por nombre. El botón **A→Z / Z→A** del encabezado de la tabla (junto al filtro de cliente) invierte el orden
- Una tarea de servidores cerrada (Hecho o Escalado) con faltantes de documentación muestra junto al estado el chip **doc incompleta · N**, donde N es la cantidad de faltantes

El orden y los clientes colapsados también se recuerdan en ese navegador.

Hacer clic en una fila abre el **drawer de detalle** desde la derecha.

## Permisos por rol

| Acción | TECHNICIAN | TL | COORDINATOR | ADMIN |
|---|---|---|---|---|
| Ver todas las tareas del ciclo | Sí (quitando filtro) | Sí | Sí | Sí |
| Filtro técnico por defecto | Propio | Todos | Todos | Todos |
| Ejecutar / completar tareas | Sí (propias) | Sí | No | Sí |
| Asignarse / reasignar una tarea activa | Sí | Sí | Sí | Sí |
| Botón "Nueva tarea" | No | No | No | Sí |
| Generar el ciclo del mes (banner) | No | Sí | No | Sí |
| Marcar como "No realizado" con motivo | No | Sí | No | Sí |
| Ciclos cerrados | Solo lectura | Solo lectura | Solo lectura | Solo lectura |

COORDINATOR accede en modo solo lectura: puede ver el estado de todas las tareas y el detalle de cada una, pero no puede ejecutar tareas ni modificarlas; la única excepción es asignarse o reasignar tareas.
