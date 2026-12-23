# Monitoreo (`/monitoreo`, ADMIN / TL / TECHNICIAN / COORDINATOR)

Vista única que junta cuatro fuentes: **Backups** (Veeam, JetBackup, Acronis), **Red** (alertas UniFi), **Vencimientos** (licencias, garantías, dominios, certificados y revisiones de servicios) y **PRTG** (sensores en alarma). Se lee en vivo; si una fuente no responde aparece el aviso "Sin lectura de X" y el resto sigue funcionando. Solo aparecen clientes **activos** en InfraOps: los archivados (por ejemplo, un lead que dejó de ser cliente) quedan fuera.

> Monitoreo reemplazó a las vistas Backups, Alertas y Vencimientos (`/notifications`), que ya no existen: los links viejos a `/notifications` abren Monitoreo filtrado en Vencimientos.

**KPIs (panel superior):** Críticos, Warnings, Sin ticket y Más viejo.

**Modos:**
- **Activos:** críticos y warnings.
- **Próximos:** ítems fuera del umbral, hasta 45 días (lo que vence más allá no se muestra).
- **Todo:** incluye los que están OK.

**Vista:** *Por cliente* (grupos desplegables), *Lista* o *Tarjetas* (una card por cliente coloreada por su peor estado, como en Backups; el click abre el drawer con la señal más grave y las demás del cliente como relacionadas). **Filtros:** por fuente, "solo sin ticket" y buscador.

**Severidades:**

| Fuente | Crítico | Warning |
|---|---|---|
| Backups | Job Failed | Warning, job sin correr hace más de 48 h o sin ninguna ejecución registrada, sin lectura |
| Red | `wan_down`, `console_offline` | `wan_failover`, `device_offline` |
| Vencimientos | Vencido | Dentro del umbral del tipo (Admin → Monitoreo → Vencimientos, 15 días por defecto) |
| PRTG | Down, device caído, probe sin conexión, múltiples alertas de un cliente (Down reconocido en PRTG también se ve crítico, sin ticket) | Warning |

Los jobs de backup del mismo cliente con el mismo problema se agrupan (×N) y comparten un único ticket.

**Red:** las alertas de UniFi de un mismo cliente comparten ticket. Al abrir ticket desde una alerta, si el cliente tiene otras alertas en curso sin ticket entran todas en el mismo ("Ticket creado · Cliente (N alertas)"); si ya tiene un ticket de Red abierto hace menos de 2 h, la alerta se suma a ese ("Sumado al ticket #X"). Una caída de WAN que ya se recuperó muestra **Estado: Recuperada** (se ve 24 h). Si el ticket se cerró en Odoo y el equipo sigue offline, el detalle muestra **"Ticket #X cerrado · sigue offline"** (link a Odoo) y se puede abrir uno nuevo. Los tickets automáticos de Red salen cada 10 minutos en horario laboral (ver Admin → Monitoreo).

**Drawer de detalle:** mismo formato que el de Mis Tareas (cliente arriba; fuente, estado y link al ticket debajo). En backups suma el resumen de jobs (OK / Warning / Error, y "N servidor sin respuesta" si corresponde) como en el mantenimiento Veeam. Muestra el detalle de la fuente (jobs del cliente agrupados por servidor Veeam / JetBackup / Acronis con los afectados resaltados; un servidor caído muestra el aviso "Revisar configuración"; datos de la alerta UniFi; vencimiento con su umbral), "Se resuelve solo cuando…", el ticket y "Más de {cliente}" con el resto de sus ítems.

**Abrir ticket:** botón manual disponible en todas las fuentes para ítems activos que todavía no tienen ticket. Un ítem que ya tiene ticket no admite otro. Mientras Odoo responde el botón muestra "Abriendo ticket…" (puede tardar unos segundos); al terminar aparece abajo un aviso verde con el número de ticket, que es un link directo a Odoo, y la tabla se actualiza sola, aunque hayas cerrado el panel. El ticket de un backup se marca como resuelto solo cuando el problema desaparece en una lectura OK.

**Configuración (solo ADMIN):** el ícono de engranaje lleva a Admin → Automatización → **Monitoreo**.

## Vencimientos

Licencias de software, garantías de hardware, dominios, certificados y **revisiones de servicios** de toda la cartera, leídos en vivo desde InfraDoc. Para ver solo esta fuente, filtrar por **Vencimientos** (o entrar desde la campana, que ya abre Monitoreo filtrado).

- **Vencido** → crítico. **Dentro del umbral del tipo** → warning (el umbral son los días configurados para ese tipo en Admin → Monitoreo → Vencimientos; 15 por defecto). **Más allá del umbral y hasta 45 días** → aparece en el modo **Próximos**.
- **Revisión de servicio:** la fecha de revisión ("Review due") de cada Service cargado en InfraDoc. Avisa que toca volver a revisar la documentación, la configuración y el estado de ese servicio. Al marcarlo como revisado en InfraDoc la fecha avanza, y el próximo ciclo genera su propio ticket. Los servicios sin fecha de revisión no aparecen.
- Cada ítem muestra el tipo, el nombre (activo, licencia, dominio, certificado o servicio) y "Vence en N días" o "*Tipo* vencido".
- **Ticket:** si el cron diario de las 8am ya creó el ticket en Odoo, se ve el link. Si no hay ticket, el KPI **Sin ticket** lo cuenta y se puede abrir a mano desde el drawer. Los tickets automáticos solo salen para los tipos habilitados en la configuración.

## PRTG

Sensores en alarma de PRTG, asignados a su cliente. Los umbrales se definen **en PRTG**; InfraOps solo toma lo que PRTG ya marca como Down, Down parcial o Warning. Se actualiza cada **1 minuto** (no en cada carga de la página).

- **Device caído:** si el sensor ping de un device está Down, aparece un único ítem "Device X caído" y las demás alarmas de ese device quedan dentro de su detalle.
- **Probe sin conexión:** un único ítem "Probe X sin conexión" que absorbe lo que cuelga de ese probe.
- **Probe sin asignar:** las alarmas de un probe que todavía no está asignado a un cliente (Admin → PRTG) no se muestran ni abren ticket. Para verlas, asignar el probe a un cliente en Admin → PRTG.
- **Reconocido en PRTG:** se ve como crítico, pero no abre ticket (ya hay alguien encima) ni suma a los KPIs.
- **Silenciar sensor** (ADMIN / TL, desde el drawer): el sensor sigue visible en Monitoreo, marcado, pero no abre tickets ni suma a los KPIs. Se deshace con **Quitar silencio** desde el mismo drawer o desde Admin → PRTG.
- El drawer muestra probe, grupo, device, sensor, mensaje, último valor, desde cuándo y un link al sensor en PRTG.

**Tickets:** el automático viene apagado por señal y por probe; "Abrir ticket" a mano funciona para ítems activos con cliente y sin ticket, aunque el automático esté apagado. Para no llenar Odoo de ruido, un ítem abre ticket solo si lleva activo unos minutos (filtro de picos) y, si un cliente suma muchas alertas juntas, se abre **un solo ticket "Múltiples alertas"** que las cubre. Un ticket puede cubrir varios ítems.

**InfraOps nunca cierra un ticket de PRTG.** Cuando la alarma desaparece agrega una nota al ticket ("Recuperado… estuvo en alarma N min") y el ítem queda como **Recuperado · ticket abierto** (no suma a Críticos ni a Sin ticket) hasta que alguien cierra el ticket en Odoo; ahí se libera solo (se revisa cada 5 min). Si la alarma vuelve mientras el ticket sigue abierto, se agrega una nota ("Volvió a alarma") en vez de abrir otro; lo mismo si pasa de Warning a Down. Si el ticket se cerró en Odoo y la alarma sigue, el ítem queda como **Ticket cerrado · sigue en alarma**: no se abre otro ni suma a los KPIs, y para dejar de verlo se silencia el sensor.

**PRTG no responde:** si PRTG falla varias lecturas seguidas, Monitoreo muestra el aviso crítico "PRTG no responde desde HH:MM" y suena la campana. Nunca abre ticket, ni recupera ni anota nada mientras no haya lectura. Si PRTG no está configurado, o el servidor acaba de arrancar y todavía no leyó, no aparece el aviso.
