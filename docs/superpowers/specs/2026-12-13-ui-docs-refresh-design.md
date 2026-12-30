# Documentación en la UI: actualización + guía de integraciones y conectividad

## Intención

La documentación de `/docs` está desactualizada: 13 archivos cortos en `frontend/src/assets/docs/`, la mayoría de agosto,
sin Monitoreo, fichas InfraDoc, control Veeam nuevo, reglas de desvío, Planificación en Admin, teles ni sidebar nuevo.
Mientras tanto `docs/manual-usuario.md` (738 líneas) está al día: la UI se desfasó porque hay dos copias del contenido.

Además falta documentar **qué tiene que existir del lado de cada sistema** para que InfraOps funcione (usuarios, roles,
puertos, NAT, servicios), para que cualquiera del equipo, ante un "no conecta", sepa por dónde encarar el problema.

## Objetivos

1. Una sola fuente de contenido: lo que se ve en `/docs` **es** el manual.
2. `/docs` al día con todas las features actuales.
3. Grupo nuevo **"Integraciones y conectividad"**, visible para **todos los roles**, una página por sistema.

## No-objetivos / anti-objetivos

- **Sin datos sensibles:** nada de IPs, hostnames reales, usuarios, contraseñas, tokens ni valores de clientes. Esos viven en
  InfraDoc. Ejemplos con valores genéricos (`veeam.cliente.com.ar`, `<puerto>`).
- **Sin paso a paso de terceros:** no se explica cómo crear un usuario en ESXi o dar permisos en Veeam, solo **qué** tiene que
  existir ("usuario de solo lectura en el host").
- No cambia el visor de `/docs` (sigue `ngx-markdown` + sidebar por grupos + filtro por rol).

## Enfoques considerados

- **A — Una sola fuente (elegido):** se parte `manual-usuario.md` en archivos por tema dentro de `assets/docs/`;
  `manual-usuario.md` queda como índice que enlaza a esos archivos. Elimina la duplicación que causó el desfase.
  Costo: cambia la costumbre de "actualizar manual-usuario.md" → se ajusta CLAUDE.md.
- **B — Reescribir `assets/docs` a mano y mantener el manual aparte:** no toca el flujo, pero vuelve a desfasarse.

Elegido A por el usuario.

## Diseño

### Estructura de `/docs` (grupos y roles)

| Grupo | Páginas | Roles |
|---|---|---|
| General | Qué es InfraOps · Primer acceso y roles · Panel lateral · Perfil · Notificaciones · Preguntas frecuentes | todos |
| Tareas | Vista de tareas (ciclo, KPIs, filtros, doc incompleta) · Ejecutar una tarea (drawer) · Estados de tarea | todos |
| Tipos de tarea | Servidores ESXi · Dominio Windows · NAS/QNAP · Veeam · Router y redes · Antivirus · UPS | todos |
| Módulos | Monitoreo · Vencimientos · Clientes | todos |
| Coordinación | Asignación de técnicos · Coordinación de visitas | según hoy (TL/ADMIN, +COORDINATOR en visitas) |
| Administración | Usuarios y pantallas · Mantenimientos (planificación, tipos, desvío) · Monitoreo (Backups, Red, Vencimientos) · Backups por cliente · Sites UniFi · Integraciones | ADMIN |
| **Integraciones y conectividad** (nuevo) | Cómo leer esta guía · Veeam · VMware ESXi · Accesos BMC / NAS / URLs ("Probar accesos") · JetBackup · Acronis · UniFi · Odoo · InfraDoc | **todos** |

DISPLAY no entra a `/docs` (sin cambios).

### Formato de cada página de integraciones

1. **Qué lee InfraOps** (una línea).
2. **Qué tiene que existir** del lado del sistema/cliente: usuario y rol, puerto/NAT, servicio, firewall/allowlist de la IP de
   ONDRA, DNS, versión mínima.
3. **Qué se carga en InfraOps y dónde** (Admin → Integraciones / Admin → Backups / Sites UniFi / ficha InfraDoc).
4. **Síntoma → qué revisar** (tabla), alineado con los mensajes que muestra la app (p. ej. `veeam-troubleshoot.ts`).

El contenido se redacta a partir del código y los `docs/*/api.md`; lo que el código no dice (lado cliente) se marca para que
el usuario lo complete o corrija en la revisión.

### Corrección incluida: usuario Veeam

El usuario de Veeam es un **usuario de Windows** agregado en Veeam con **permisos de solo lectura** (no administrador).
Hoy dicen "administrador": `frontend/src/app/shared/utils/veeam-troubleshoot.ts` (caso `auth`: "rol Veeam Backup
Administrator") y `manual-usuario.md` (Integraciones → Veeam). Se corrigen ambos, test primero.
*Decisión propia a confirmar:* nombrar el rol como "Veeam Backup Viewer".

### Archivos

- `frontend/src/assets/docs/*.md`: se reemplazan los 13 actuales por los nuevos (nombres `NN-tema.md`, numeración por grupo).
- `frontend/src/app/features/docs/data/docs-sections.ts`: nueva lista de secciones.
- `docs/manual-usuario.md`: queda como índice con links a `frontend/src/assets/docs/`.
- `CLAUDE.md`: "proponer actualizar `docs/manual-usuario.md`" → "proponer actualizar la página de `frontend/src/assets/docs/` que corresponda".
- `docs/dependencias-datos-externos.md` sigue aparte (es referencia técnica de campos), enlazado desde la guía.

### Branch

`docs/ui-docs-refresh` (incluye código: `docs-sections.ts` y el fix de `veeam-troubleshoot.ts` con su spec).

## Para el implementador

- Mover contenido, no reescribirlo: el manual ya está al día; ajustar solo lo que referencie rutas viejas (`/backups`,
  `/alertas`, `/schedules`) o la tabla de "Secciones disponibles" del propio manual.
- Páginas de integraciones: borrador desde código, después revisión del usuario página por página.
- Verificar que no queden IPs/hosts reales en ningún `.md` de `assets/docs` (grep de patrones IPv4 y `ondra.com.ar` salvo genéricos).
