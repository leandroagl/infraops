# Sidebar sin toolbar (estilo Faceit) — diseño corto

**Mockup aprobado:** `docs/mockups/sidebar-v2.html` → variante "B+A · ítems con ícono".

## Por qué
Liberar el alto que ocupa la toolbar y darle al panel lateral jerarquía visual: grupos en cards con fondo distinto al del panel, marca propia (logo + favicon nuevos).

## Qué se construye
- **Se elimina `mat-toolbar`** del shell. El sidenav ocupa todo el alto (ancho ~212px, fondo `--surface`).
- **Header del panel:** logo InfraOps (SVG naranja, sin metadata C2PA) + "InfraOps" (mono) + `app-notification-bell`.
- **Card de usuario** (debajo del header): avatar, nombre, rol; click abre el mismo menú de hoy (Mi perfil / Cerrar sesión).
- **Card "Operación"** (título + mes actual): Dashboard, Mis tareas, Monitoreo, Vencimientos — ítems con ícono.
- **Card Clientes** suelta.
- **Card inferior** (empujada abajo): Documentación + Admin.
- Cards en `--elevated`, borde `--border-lo`, radio 10px; activo con `--accent-bg/--accent-bd` como hoy.
- **Favicon** `assets/img/favicon.ico` reemplazado por `InfraOps_favicon.ico`; logo en `assets/img/infraops-logo.svg`.

## Decisiones mías (corregibles)
- **Contadores en ítems: fuera de alcance** (no existen hoy; feature aparte).
- **Modo cliente** (`clientContext`): header + card de usuario se mantienen; la nav del cliente (Volver / Overview / Mantenimientos) va en una card en lugar de Operación/Clientes/Docs-Admin.
- **DISPLAY (tele):** sin panel ni toolbar → dashboard a pantalla completa, sin chrome. Revocación sigue siendo desactivar el usuario (como hoy).
- Visibilidad de ítems por rol: igual que hoy.
- Menús de campana y usuario se abren hacia la derecha del panel.

## Approaches considerados
- A (Faceit fiel, avatar en header), B (usuario en card arriba, ítems título+subtítulo), C (secciones con label + barra de utilidades).
- Elegido: **distribución de B + agrupación de A + ítems con ícono**, Docs y Admin juntos.

## Alcance técnico
`core/shell/shell.component.{html,scss,ts,spec.ts}`, `notification-bell` (estilos/posición del menú), `assets/img/`, `index.html` si cambia el favicon. TDD sobre el spec del shell (estructura: sin toolbar, card usuario, grupos, DISPLAY sin chrome).
