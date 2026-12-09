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
