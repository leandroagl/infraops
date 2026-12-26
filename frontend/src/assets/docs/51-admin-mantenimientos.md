# Mantenimientos (Admin)

## Configuración de Mantenimientos (Admin → Automatización → **Mantenimientos**, solo ADMIN)

Tiene tres tabs: **Planificación** (ver más abajo), **Tipos de tarea** y **Reglas de desvío**. La URL recuerda el tab abierto (`?tab=planificacion` / `?tab=tipos` / `?tab=desvio`); sin `?tab=` abre Planificación. El engranaje de `/tasks` abre directo Tipos de tarea.

**Tipos de tarea:** configura, por tipo de tarea de mantenimiento, el tiempo predefinido que se imputa en Odoo al cerrar la tarea, los tags de Odoo que se aplican al ticket, y las descripciones de ticket y timesheet (si se dejan vacías, se usa el texto estándar de ese tipo de tarea).

Para **Mantenimiento de hosts VMware/BMC** se configuran además los **hosts ONDRA**: servidores propios de ONDRA que se excluyen del mantenimiento de clientes y se asignan al cliente interno.

## Reglas de desvío (Admin → Automatización → Mantenimientos → tab **Reglas de desvío**, solo ADMIN)

La dirección vieja `/admin/reglas-desvio` redirige a este tab.

Catálogo de las señales que puede detectar cada control (QNAP, Veeam, Windows/AD, UPS, Antivirus). Cuando una señal activa se cumple, el drawer muestra un **ticket sugerido** (ver "Desvíos" en Tipos de tarea) y el técnico decide si lo confirma o lo descarta.

- **Equipo:** los tickets de desvío siempre se abren en el equipo de **Soporte** configurado en Integraciones → Odoo. Si no está configurado, la pantalla lo avisa y confirmar un desvío da error.
- **Por tipo de tarea:** cada bloque muestra cuántas señales están activas y los **tags** de Odoo que se aplican a todos sus tickets.
- **Por señal:** el interruptor la activa o la apaga. En las señales numéricas se edita el umbral dentro de la frase (por ejemplo "Espacio usado llega a **90** % o más"); se guarda solo al salir del campo o con Enter. Las señales nuevas aparecen apagadas.
- **Textos del ticket (lápiz):** título y descripción. Si se dejan vacíos se usa el texto predeterminado. Se pueden usar las variables `{cliente}`, `{tipo}`, `{señal}`, `{valor}` y `{umbral}`. La descripción del ticket es solo el texto cargado (el predeterminado ya incluye la señal y el valor detectado). "Restaurar predeterminados" vuelve a los textos estándar.
- **Excepciones por cliente:** desde el botón "Excepciones" de cada señal se puede definir, para un cliente puntual, **otro umbral** o **no aplicar** la señal. Una excepción no activa una señal que está apagada para todos.

Las señales en sí (qué se controla y cómo se calcula) se definen en el código; desde esta pantalla solo se configuran.

## Planificación de mantenimientos (Admin → Automatización → Mantenimientos → tab **Planificación**, solo ADMIN)

Primera tab de Mantenimientos (`?tab=planificacion`; la ruta vieja `/schedules` redirige acá). Define a qué clientes se les genera mantenimiento cada mes y con qué técnico, y permite generar el ciclo. Todo en una sola pantalla, de arriba hacia abajo:

**1. Historial del año.** Una tira con los 12 meses: grupo del mes (A/B), tareas creadas y cuántas quedaron sin hacer al cierre (en rojo si hubo). El mes en curso muestra las hechas hasta ahora; los futuros aparecen atenuados. Las flechas cambian de año.

**2. Ciclo del mes.** Card con el mes en curso, su grupo y si ya se generó:
- **Sin generar:** muestra los chequeos que bloquean la generación — clientes del grupo sin técnico, tipos de tarea sin tags de Odoo (con link a la tab Tipos de tarea) o ningún cliente en el grupo — y el botón **Generar &lt;mes&gt;**. También avisa, sin bloquear, qué clientes del mes tienen NAS y no tienen Veeam cargado en Backups: a esos no se les genera el control de Veeam.
- **Generando:** corre en segundo plano y muestra el avance (primero cierra el mes anterior, después "45 de 120"). Se puede salir o recargar la página: al volver se retoma el avance.
- **Generado:** tareas, realizadas y clientes del ciclo, con el botón **Completar ciclo**: crea solo las tareas que faltan (por ejemplo, de un cliente agregado después o si la generación se cortó). No duplica ni vuelve a rotar técnicos.

Si alguna tarea no se pudo crear, al terminar aparece la lista por cliente y tipo con el motivo. Corregilo y usá **Completar ciclo**. Los controles que no corresponden al cliente (por ejemplo, no tiene UPS) no se listan. Los clientes archivados en InfraDoc no entran en el ciclo.

> **Cierre automático del mes anterior:** al generar un mes nuevo, todas las tareas `PENDIENTE` o `EN CURSO` del mes anterior pasan a `NO REALIZADO` con motivo "Cierre automático de fin de mes".

**3. Asignaciones por cliente.** Una banda resumen (clientes · grupo A · grupo B · sin grupo · sin técnico) con filtro por técnico y buscador, y una card por grupo: **Sin grupo** (arriba, solo si hay; no generan tareas), **Grupo A · meses pares** (Feb · Abr · Jun · Ago · Oct · Dic) y **Grupo B · meses impares** (Ene · Mar · May · Jul · Sep · Nov). Cada fila tiene:
- el selector de grupo (A · Par / B · Impar / —): al cambiarlo, el cliente pasa a la card de su nuevo grupo;
- los meses activos marcados;
- el técnico asignado (resaltado en amarillo si el cliente tiene grupo pero no técnico).

Los cambios se guardan al instante ("Cambios guardados" arriba a la derecha) y se reflejan en la card del ciclo sin recargar. Si el guardado falla, la fila vuelve a su valor anterior.

**Rotación** (botón del header, muestra si está activa): abre el popup para activar la rotación automática de técnicos. Cuando está activa, cada generación (o cada dos, según la frecuencia) redistribuye los clientes en round-robin equilibrado entre los técnicos; el popup muestra la distribución propuesta antes de guardar.

> El **TL** no entra a Admin: genera el ciclo desde el banner de `/tasks` (ver Vista de Tareas). Las asignaciones y la rotación son solo ADMIN.
