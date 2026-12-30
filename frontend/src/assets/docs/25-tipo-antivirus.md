# Control de antivirus (AV)

Se genera cada dos meses para los clientes que tienen al menos una licencia de seguridad (Kaspersky, Trend, etc.) registrada en InfraDoc. El formulario muestra una tarjeta por cada licencia del cliente (puede haber más de una, por ejemplo durante una migración). El nombre, tipo, asientos contratados y vencimiento de la licencia se leen en vivo de InfraDoc; los conteos los carga el técnico mirando la consola del antivirus.

Para cada licencia se registra, en orden:
1. **Reporte a la consola:** equipos sin reportar (sin conexión hace más de 7 días) con sus hostnames, y equipos dados de baja y eliminados de la consola (liberan licencia).
2. **Licencias vs equipos:** asientos contratados (solo lectura, de InfraDoc) y equipos en consola; una barra muestra el % de uso. Si la licencia es por usuario, un aviso recuerda que el % contra equipos puede no reflejar un exceso real.
3. **Bases / agente:** equipos con bases de firmas desactualizadas.
4. **Detecciones:** elementos limpiados de cuarentena (solo registro).

Más un campo de observaciones generales al final. El vencimiento de cada licencia se muestra solo como dato; las alertas y los tickets por vencimiento salen de Monitoreo (fuente Vencimientos).

**Desvíos:** al guardar o completar, si algún valor supera los umbrales configurados en Admin (uso de licencias excedido o muy bajo, equipos sin reportar, equipos desactualizados) aparece un banner de **desvío**. El técnico decide **Confirmar y crear ticket** (abre un ticket en Odoo) o **Descartar**. Nunca se crea un ticket automáticamente. Los desvíos ya confirmados quedan en la card **Desvíos resueltos**, con el número de ticket como link directo a Odoo.
