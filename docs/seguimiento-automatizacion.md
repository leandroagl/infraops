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
