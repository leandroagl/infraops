# Rediseño módulo Integraciones (Admin) — Acordeón

Fecha: 2026-12-02 · Tamaño: cambio chico (rework visual de un componente)

## Intención y porqué

La pestaña Admin → Integraciones muestra 8 integraciones como formularios
completos en una grilla de 3 columnas. Cada integración tiene distinta cantidad
de campos (Odoo: 6, UniFi Site Manager: 1), así que la grilla queda despareja,
con cards de alturas distintas y mucho espacio muerto. Además expone todas las
credenciales (enmascaradas) de un vistazo.

Se reemplaza por un **acordeón**: lista de paneles colapsables, credenciales
ocultas hasta expandir, estado de conexión siempre visible.

## Goals

- Eliminar el espacio muerto y la altura dispar de la grilla actual.
- No mostrar los campos/credenciales hasta que el usuario expande.
- Mantener el estado de conexión visible en la fila colapsada.
- Conservar el flujo actual probar/guardar **inline** dentro de cada panel.

## Non-goals / anti-goals

- No tocar el backend ni el `IntegrationConfigService`.
- No cambiar la lógica de guardado, test de conexión, máscara de secretos ni
  los DTOs. Es solo reestructuración de template + estilos (+ estado de
  apertura en el componente).
- No cambiar qué integraciones existen ni sus campos.

## Constraints

- Angular Material obligatorio para lo interactivo → usar `mat-expansion-panel`
  / `mat-accordion`. Sin standalone components.
- Form fields 32px por regla global; `appearance="outline"`.
- Tokens de `tokens.scss`, sin `::ng-deep` (overrides vía custom properties /
  clases). Sin colores fuera del design system.
- Actualizar specs del componente (TestBed con `NoopAnimationsModule` + módulos
  Material usados).

## Approaches considerados

- **A — Acordeón (elegido).** Lista de paneles colapsables; ataca directo los 3
  problemas y conserva test/save inline.
- **B — Tabla + diálogo** (como Vencimientos/Mantenimientos). Más consistente con
  el resto de admin, pero "Probar conexión" encaja mal en un diálogo y son 8
  diálogos nuevos. Descartada.
- **C — Grilla uniforme forzada.** No ataca la raíz (contenido dispar) y sigue
  mostrando todo. Descartada.

## Detalles decididos (validados en mockup)

- Grilla de **2 paneles por fila**, a todo el ancho con tope ~1500px.
- Fila colapsada: `icono · nombre · descripción · badge de estado · chevron`.
  La "última modificación" NO va en la fila colapsada (no entra en media
  columna); aparece dentro del panel al expandir, en la barra de acciones.
- Al expandir, el panel **se despliega en su lugar, al mismo ancho de media
  columna** (no salta a full width). El panel hermano de la fila queda colapsado.
- **Un solo panel abierto a la vez** (al abrir otro se cierra el anterior).
- Animación de apertura **suave** (~260ms, easing estándar del sistema), sin
  saltos.
- El form interno mantiene sus campos actuales (filas de 2 columnas donde ya
  las hay). Estado de conexión: ok / error / sin probar, con los colores
  `--ok / --crit / neutral`.

## Qué queda al builder

- Decidir el componente de acordeón: preferible `mat-expansion-panel` dentro de
  una grilla CSS de 2 columnas, con overrides de estilo para igualar el mockup
  (fila custom en el header, mismo ancho al expandir, animación). Si
  `mat-expansion-panel` pelea con el requisito de "expandir en el lugar a media
  columna", evaluar toggle propio accesible — pero primero intentar con Material.
- Reusar el componente/markup repetido de cada panel (8 integraciones con el
  mismo esqueleto) para no duplicar: evaluar un sub-componente de panel en el
  propio módulo o `shared/`.
- Mantener intactos los `FormGroup`, `save*`, `test*`, máscara y toggles de
  visibilidad existentes.
