# Monitoreo (Admin)

## Monitoreo (Admin → Automatización → **Monitoreo**, solo ADMIN)

Junta la configuración de las fuentes de `/monitoreo` en tabs. Las rutas viejas (`/admin/alertas`, `/admin/red`, `/admin/vencimientos`) redirigen al tab correspondiente.

Debajo del título se ve, solo lectura, **cuándo corren los tickets automáticos** (Backups diario 07:30 · Red cada 10 min L–V 9–18 · Vencimientos diario 08:00) y la **última corrida** de cada fuente. PRTG no aparece: lo maneja su propia lectura de cada 1 minuto.

- **Backups** y **Red:** catálogo de señales (ver abajo).
- **PRTG:** catálogo de señales de PRTG (ver abajo).
- **Vencimientos:** creación automática de tickets por tipo (ver "Configuración de Vencimientos").

Qué clientes entran en cada fuente se sigue definiendo en "Por cliente": Backups (servidores/jobs por cliente) y Sites UniFi.

## Señales y tickets automáticos de Backups y Red (Admin → Monitoreo → **Backups** / **Red**, solo ADMIN)

Ambos tabs funcionan igual que Reglas de desvío. Arriba hay un banner con el **equipo de Odoo** donde se abren los tickets ("Soporte (por defecto)"). Debajo, una tarjeta por fuente, con sus tags y un contador "N de M activas". Cada señal es una fila:

- **Interruptor:** activa o apaga la señal. Si está apagada, no aparece en `/monitoreo`.
- **Umbral:** va dentro de la frase. Hoy solo `backup.stale` lo tiene: "Un job no corre hace más de N h" (48 por defecto).
- **Excepciones:** para un cliente puntual, otro umbral o "no aplicar".
- **Textos del ticket (lápiz):** título y descripción; vacío = texto predeterminado. Variables: `{cliente}`, `{señal}` y `{detalle}`. Predeterminados: `[Backup] {cliente}: {señal}` / `[UniFi] {cliente}: {señal}`, con descripción `{detalle}`.
- **Ticket automático:** abre el ticket solo, sin técnico asignado. Viene apagado.

**Señales de Backups:** job fallido, job con advertencia, job que no corre hace más de N h, y sin datos de backup.
**Señales de Red:** WAN caída, consola UniFi offline, WAN en failover y dispositivo de red offline, más **"Agrupar en un ticket si un cliente tiene más de 1 alerta"**. Esta última no es una alerta: activa la agrupación por cliente (ver abajo) y sus textos son los del ticket agrupado (`{señal}` = "N alertas de red"). Viene encendida; apagada o con excepción para un cliente, vuelve a ser un ticket por alerta.

Una señal sin configuración está activa y sin ticket automático.

**Cómo corren los tickets automáticos:**

- **Backups:** diario a las **7:30** (lectura en vivo). **Vencimientos:** diario a las **8:00** (ver más abajo).
- **Red:** cada **10 minutos, de lunes a viernes de 9 a 18** (última corrida 17:50; los feriados corre igual). Una alerta abre ticket solo si sigue **en curso en dos corridas seguidas** (10 a 20 minutos), así un reinicio de un AP o un switch no genera ticket. Lo que cae de noche y sigue caído a la mañana se tiquetea a las 9:10; lo que se recuperó solo, no.
- Sin alud: al activar "Ticket automático" solo se abren tickets para problemas que aparezcan después, nunca para lo que ya estaba activo.
- Un ticket por incidente: si alguien cierra el ticket y el problema sigue, no se abre otro. Si el problema se resuelve y vuelve, sí se puede abrir uno nuevo.
- Si Odoo falla, se reintenta en la próxima corrida.

**Qué no genera ticket automático (importante):**

- Los problemas que aparecen **entre que se activa "Ticket automático" y la próxima corrida del cron** no se ticketean; solo cuentan los que aparezcan a partir de esa corrida.
- En **Red**, una caída de WAN (o un failover) que **ya se recuperó** no abre ticket automático: se ve 24 h en `/monitoreo` y se puede tiquetear a mano. Si el cliente ya tiene un ticket de Red abierto en las últimas 2 h, se suma a ese ticket como nota.
- En **Red**, si el ticket se cerró en Odoo y el equipo sigue offline, no se abre otro solo (el ítem muestra "Ticket #X cerrado · sigue offline").
- **Bajar un umbral** hace que los ítems que ahora coinciden cuenten como nuevos, y por lo tanto pueden generar ticket.
- **Volver a activar una señal o una excepción** no ticketea lo que ya estaba activo en ese momento; solo lo que aparezca después.
- Una caída transitoria de la lectura (cliente sin conexión con su servidor de backup) no reinicia la protección: al volver, los problemas viejos siguen sin ticket.
- Si la descripción personalizada no incluye `{detalle}`, el detalle del problema se agrega igual al final del ticket.

**Red: un ticket por cliente.** Con la agrupación encendida, las alertas de un mismo cliente (aunque sean de sedes distintas) van juntas:

- Si el cliente ya tiene un ticket de Red **abierto por InfraOps hace menos de 2 h**, las alertas nuevas se **suman** a ese ticket como nota interna ("Se suma: …"). Pasadas las 2 h se abre un ticket nuevo, para que un ticket viejo no junte problemas que no tienen nada que ver.
- Si no, con **2 o más alertas** se abre **un único ticket** con una línea por alerta.
- Con una sola alerta, ticket individual como siempre.
- Cuando una alerta deja de estar en curso, el ticket recibe la nota **"Recuperado HH:MM"**; si vuelve a caer con el ticket abierto, **"Volvió a caer HH:MM"**. InfraOps nunca cierra el ticket: lo cierra un técnico en Odoo. Las notas se escriben en horario de la corrida (lo de la noche, a las 9:00).
- Las caídas de WAN que llegan partidas en dos tramos seguidos cuentan como una sola alerta.

## Señales de PRTG (Admin → Monitoreo → **PRTG**, solo ADMIN)

Mismo formato que Backups y Red (banner de equipo y tags, toggle, textos del ticket, ticket automático apagado por defecto), con dos diferencias:

- **No hay umbral de sensor:** los umbrales (cuándo un sensor pasa a Down o Warning) se definen en PRTG. El número de cada señal son los **minutos de filtro de picos** ("Sensor en Down por más de 3 min"): el ítem tiene que llevar ese tiempo en alarma antes de abrir ticket (3 por defecto).
- **Múltiples alertas:** "Agrupar en un ticket si un cliente suma más de N alertas en 3 min" (5 por defecto): en lugar de N tickets, se abre uno solo que las cubre y las nuevas de esa ventana se suman con una nota. Los 3 min se cuentan desde que cada alerta pasa su filtro de picos, así una ráfaga se agrupa aunque todas hayan esperado esos minutos.
- **Sin excepciones por cliente:** en su lugar se silencian sensores puntuales (Admin → PRTG).

Señales: sensor en Down, sensor en Warning, device caído, probe sin conexión y múltiples alertas. El ticket automático exige además que el **probe** del cliente lo tenga activado (Admin → PRTG). El probe sin conexión respeta el toggle de su señal pero no el del probe. Los tickets salen sin técnico asignado, en el equipo configurado, y no se cierran desde InfraOps (ver Monitoreo → PRTG). Lo que ya estaba en alarma al activar una señal o un probe no genera ticket.

## Configuración de Vencimientos (Admin → Monitoreo → **Vencimientos**, solo ADMIN)

Controla la creación automática de tickets en Odoo para vencimientos próximos. Corre en el mismo cron de Monitoreo que Backups y Red, todos los días a las **8:00**, y decide **por tipo de vencimiento**: un vencimiento abre ticket si entró a la ventana configurada desde la corrida anterior, no tiene ticket y su tipo está habilitado y con equipo.

Mismo formato que las tabs Backups y Red: una fila por tipo (Garantía, Certificado, Dominio, Licencia, Revisión de servicio). **Revisión de servicio** toma la fecha de revisión de los Services de InfraDoc y arranca apagado, como cualquier tipo nuevo: al prenderlo, las revisiones ya vencidas no abren ticket solas (ver abajo). El toggle, los días ("Abrir ticket N días antes") y el equipo se guardan al cambiarlos ("Cambios guardados" arriba a la derecha); el lápiz abre el popup con el resto (nombre de la tarea, tiempo, tags y textos). La fila muestra chips con la cantidad de tags, el tiempo y "texto propio" si hay nombre o textos personalizados.

| Campo | Descripción |
|---|---|
| Habilitado | Si está apagado, ese tipo nunca genera ticket automático, sin importar el resto de la config |
| Equipo Odoo | A qué equipo (`team_id`) va el ticket. Obligatorio si el tipo está habilitado: no se puede activar un tipo sin equipo ni quitarle el equipo a uno activo |
| Días | Con cuántos días de anticipación al vencimiento se crea el ticket. Es también desde cuándo Monitoreo lo muestra como advertencia |
| Tags Odoo | Tags que se aplican al ticket (opcional, desde el lápiz) |

> **Al activar un tipo** (por primera vez o después de haberlo apagado), el sistema no crea tickets para lo que ya estaba vencido o dentro de la ventana en ese momento: solo para lo que entre a la ventana de ahí en adelante. Esto evita un alud de tickets el día que se activa un tipo. Lo que haya quedado sin ticket se ve en Monitoreo → Vencimientos con el filtro "Sin ticket" y se abre a mano.

Los tickets se crean sin técnico asignado (quedan en la cola del equipo configurado, a triagear manualmente) y sin línea de venta asociada.
