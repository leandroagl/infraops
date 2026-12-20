# Automatización de operaciones técnicas — seguimiento

Updates para la cadena de mail con el stakeholder externo. Un bloque por proceso que InfraOps pasó a automatizar
(Proceso / Antes vs Ahora / Herramienta / Métrica de impacto / Estado). Si no hay un número concreto, la métrica
queda pendiente: no se inventa.

---

## 2026-12-09 — Tickets automáticos por fallas de backup y alertas de red

**Proceso:** apertura de tickets por fallas de backup (Veeam, JetBackup, Acronis) y por alertas de red (UniFi).

**Antes:** alguien del equipo tenía que revisar la bandeja de monitoreo, detectar el backup fallido o sin correr y
abrir el ticket en Odoo a mano. Las reglas eran fijas: un cliente con backup semanal aparecía siempre como "sin
correr" y no había forma de ajustarlo.

**Ahora:** InfraOps abre el ticket solo cada mañana (backups 7:30, red 8:00), en el equipo y con los tags
configurados. Desde Admin se decide, por tipo de falla, qué se vigila, con qué umbral y si genera ticket automático,
con excepciones por cliente. No genera tickets repetidos ni una avalancha de tickets por lo que ya estaba pendiente
al activarlo.

**Herramienta:** InfraOps (módulo Monitoreo) + Odoo.

**Métrica de impacto:** pendiente; todavía no hay un número medido.

**Estado:** implementado, pendiente de puesta en producción.

---

## 2026-12-10 — Control mensual de backups Veeam con datos leídos de Veeam

**Proceso:** control mensual de los backups Veeam de cada cliente (fulls del mes por VM y cobertura).

**Antes:** el técnico entraba a la consola de Veeam y cargaba a mano, VM por VM, el tipo de cobertura y cuántos fulls
tuvo en el mes. No había un cruce contra el inventario documentado ni contra lo que corre en VMware.

**Ahora:** al abrir la tarea, InfraOps lee de Veeam los jobs, los fulls del mes y el último backup de cada VM, y los
muestra por job con su retención. Marca solo lo que necesita atención (fulls insuficientes, job que dejó de correr) y
detecta VMs sin backup o sin documentar comparando Veeam, VMware e InfraDoc. El técnico solo elige la cobertura de las
VMs que no están en ningún job. Si Veeam no responde, se carga a mano como antes.

**Herramienta:** InfraOps (mantenimiento Veeam) + API de Veeam + InfraDoc.

**Métrica de impacto:** pendiente; todavía no hay un número medido.

**Estado:** implementado, pendiente de prueba y puesta en producción.

---

## 2026-12-12 — Registro de pruebas de restore de Veeam

**Proceso:** pruebas periódicas de restore de los backups Veeam de cada cliente.

**Antes:** la prueba de restore dependía de que alguien se acordara de hacerla; no quedaba registro de qué VM se
probó, cuándo ni con qué resultado, y el tiempo invertido no se cargaba en ningún ticket.

**Ahora:** el control mensual de Veeam lleva un ciclo por cliente: sugiere qué VM probar (la primera que falta) y
registra tipo de prueba, restore point, duración y resultado. El ciclo se completa cuando todas las VMs respaldadas
tienen una prueba exitosa. Cada prueba genera un ticket sugerido para cargar el tiempo, y si falla queda marcada como
problema. Los meses sin prueba quedan registrados. Además, el control cruza en vivo las VMs de cada host ESXi con lo
que respalda Veeam (incluidos los Veeam Agent).

**Herramienta:** InfraOps (mantenimiento Veeam) + API de Veeam + VMware + InfraDoc + Odoo.

**Métrica de impacto:** pendiente; todavía no hay un número medido.

**Estado:** implementado, pendiente de prueba y puesta en producción.

---

## 2026-12-13 — Varios servidores Veeam por cliente y diagnóstico de conexión

**Proceso:** monitoreo diario y control mensual de backups Veeam en clientes con más de un servidor Veeam.

**Antes:** InfraOps leía un solo servidor Veeam por cliente; si el cliente tenía otro (por ejemplo, uno por sede), sus
jobs había que revisarlos a mano en la consola. Cuando un servidor no respondía, el técnico solo veía un error genérico
y tenía que averiguar por su cuenta si era DNS, firewall, credenciales o versión.

**Ahora:** se cargan todos los servidores Veeam del cliente y tanto Monitoreo como el control mensual leen cada uno por
separado y muestran los jobs agrupados por servidor. Si uno cae, el resto se sigue mostrando y las VMs de ese servidor
se cargan a mano como antes. El aviso indica qué revisar según el tipo de falla (nombre que no resuelve, timeout,
conexión rechazada, credenciales o versión de API).

**Herramienta:** InfraOps (Monitoreo y mantenimiento Veeam) + API de Veeam.

**Métrica de impacto:** pendiente; todavía no hay un número medido.

**Estado:** implementado, pendiente de prueba con datos reales y puesta en producción.

---

## 2026-12-16 — Revisión periódica de servicios documentados

**Proceso:** revisión periódica de la documentación, configuración y estado de los servicios de cada cliente.

**Antes:** la fecha de revisión de cada servicio quedaba en InfraDoc y dependía de que alguien entrara a mirarla; sin
ticket, el hábito se perdía.

**Ahora:** cuando se acerca o vence la fecha de revisión de un servicio, aparece en Monitoreo y se abre solo un ticket
en Odoo para el equipo configurado. Al marcar el servicio como revisado, la próxima fecha genera su propio ticket.

**Herramienta:** InfraOps (Monitoreo → Vencimientos) + InfraDoc + Odoo.

**Métrica de impacto:** pendiente; todavía no hay un número medido.

**Estado:** implementado, pendiente de prueba y puesta en producción.

---

## 2026-12-16 — Control de accesos y registro de auditoría

**Proceso:** control de quién entra a InfraOps, bloqueo de intentos de acceso indebidos y revisión de cambios sensibles
(usuarios, contraseñas, credenciales de integraciones).

**Antes:** no quedaba registro de quién se logueaba, quién fallaba ni quién cambiaba usuarios o credenciales; detectar
un intento de acceso indebido dependía de que alguien lo notara. Para cortarle el acceso a alguien (una notebook
perdida, una sesión abierta en otra PC) había que desactivar el usuario.

**Ahora:** cada login, intento fallido, cambio de contraseña, alta/baja/edición de usuarios y cambio de integraciones
queda registrado con fecha, usuario e IP, y se consulta desde Admin → Auditoría (con filtros, exportación y aviso de IPs
con varios intentos fallidos seguidos). Las cuentas se bloquean solas tras 10 intentos fallidos y un admin puede
desbloquearlas. Las sesiones se renuevan solas mientras se usa el sistema y un admin puede cerrarlas en todos los
dispositivos de un usuario con un clic.

**Herramienta:** InfraOps (Admin → Auditoría y Admin → Usuarios).

**Métrica de impacto:** pendiente; todavía no hay un número medido.

**Estado:** implementado, pendiente de prueba y puesta en producción.

---

## 2026-12-16 — Registro de tickets abiertos por InfraOps

**Proceso:** seguimiento de los tickets que InfraOps abre en Odoo (tareas del ciclo, desvíos en mantenimientos,
alertas de backups y red, vencimientos).

**Antes:** cada ticket quedaba registrado solo dentro de su tarea o alerta; para saber qué se había abierto en un
período, desde dónde y quién lo había abierto, había que recorrer tarea por tarea. En Odoo todos figuran creados por el
mismo usuario de integración, sin origen.

**Ahora:** todos los tickets que abre InfraOps quedan en un único registro (Admin → Auditoría → Tickets Odoo) con fecha,
cliente, origen y si los abrió una persona o la creación automática. Se filtra por período, cliente, origen o persona y
se exporta a CSV. Lo consultan administración, el Team Leader y Coordinación.

**Herramienta:** InfraOps (Admin → Auditoría) + Odoo.

**Métrica de impacto:** pendiente; el registro empieza a dar números de tickets automáticos vs. manuales por mes desde
su puesta en producción.

**Estado:** implementado, pendiente de prueba y puesta en producción.

---

## 2026-12-19 — Resumen diario de vencimientos SLA por técnico

**Proceso:** seguimiento de los tickets de Odoo con SLA vencido o por vencer de cada técnico.

**Antes:** cada técnico tenía que entrar a Odoo y buscar por su cuenta qué tickets suyos tenían el SLA vencido o por
vencer ese día; no había un aviso que se lo trajera.

**Ahora:** de lunes a viernes a las 9:00, cada técnico recibe en Odoo un chat con sus tickets vencidos (con fecha y hora
de vencimiento) y los que vencen ese día (con la hora), cada uno con su link al ticket y el tipo de SLA (1ª respuesta o
resolución). Quien tiene configurado Odoo para recibir notificaciones por mail lo recibe también por mail. El chat
conserva el historial día a día. Corre desde InfraOps contra la API de Odoo, sin automatizaciones dentro de Odoo (que
Odoo cobra aparte).

**Herramienta:** InfraOps + Odoo (chat y mail).

**Métrica de impacto:** pendiente; todavía no hay un número medido.

**Estado:** implementado y probado contra la base de prueba de Odoo, pendiente de puesta en producción.

**Crédito:** la idea, la prueba y el prototipo (un script contra la API de Odoo) fueron de Cristian Fernandez; InfraOps
toma su lógica como base y la integra con el mismo criterio de tickets abiertos que el dashboard.

---

## 2026-12-20 — Alarmas de PRTG en Monitoreo con ticket automático

**Proceso:** seguimiento de las alarmas de PRTG de cada cliente (sensores caídos o en advertencia, equipos caídos,
probes sin conexión) y apertura de su ticket en Odoo.

**Antes:** las alarmas se miraban en la consola de PRTG y el ticket en Odoo se abría a mano. No quedaba claro qué alarma
ya tenía ticket, una caída de un equipo generaba muchas alarmas sueltas y, al recuperarse, había que acordarse de
registrarlo en el ticket.

**Ahora:** InfraOps lee PRTG cada minuto y muestra las alarmas en Monitoreo, junto con backups, red y vencimientos. Si
una alarma dura más que el filtro de picos configurado, abre sola el ticket en Odoo para el equipo elegido. Un equipo
caído o un probe sin conexión se agrupan en una sola alarma, y si un cliente suma varias alertas en pocos minutos van a
un único ticket. Las recuperaciones, rebotes y empeoramientos quedan como notas en el mismo ticket, que siempre cierra
el técnico. Las alarmas que se decide no atender se pueden silenciar, y si PRTG deja de responder llega un aviso en la
campana.

**Herramienta:** InfraOps (Monitoreo → PRTG) + PRTG + Odoo.

**Métrica de impacto:** pendiente; el registro de Tickets Odoo de Auditoría va a dar los tickets abiertos por PRTG por
mes.

**Estado:** implementado y en uso, con el ticket automático activo; pendiente de pasar a la versión principal en el
merge de fin de mes.
