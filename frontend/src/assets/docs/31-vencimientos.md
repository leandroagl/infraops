# Alertas de vencimiento (`/notifications`, accesible a todos los roles)

Lista de todos los ítems con fecha de vencimiento próxima o ya vencida en toda la cartera de clientes. Se lee en vivo desde InfraDoc en cada visita, no se cachea nada.

**Tipos de alerta:**
- Licencias de software
- Garantías de hardware
- Dominios web
- Certificados

**Semáforo visual (panel superior, funciona como filtro rápido al hacer clic):**
- 🔴 **Vencidos:** ya pasó la fecha
- 🔴 **Esta semana:** vence en los próximos 7 días
- 🟡 **Próximos:** vence entre 8 y 20 días
- 🔵 **Atención:** vence entre 21 y 45 días

**Filtros:** buscador por cliente, filtro por tipo (en el header de la columna Tipo), y las cuatro zonas del panel superior. No hay límite de días ni checkbox — siempre se trae el histórico completo, los filtros ya acotan la vista.

**Columnas de la tabla:**

| Columna | Descripción |
|---|---|
| Cliente | Cliente al que pertenece el ítem (ordenable) |
| Ítem | Nombre del activo, licencia, dominio o certificado — marca, modelo y N° de serie se muestran debajo cuando aplican |
| Tipo | Categoría de la alerta (filtro en el header) |
| Vence | Fecha de vencimiento junto con "vence en N días" / "vencido hace N días" (ordenable) |
| Ticket | Enlace al ticket de Odoo si ya se creó automáticamente, "pendiente" si el ítem está dentro de la ventana de creación pero el ticket todavía no se generó, o "—" si todavía no corresponde |

Para **ADMIN**, un ícono de engranaje en el encabezado de la página abre Admin → Monitoreo, tab Vencimientos (ver **Monitoreo (config)** en Administración).
