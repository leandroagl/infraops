# Rediseño visual de cards — Control UPS y Control Antivirus

**Fecha:** 2026-12-02
**Branch:** `feature/ups-av-card-redesign`
**Alcance:** solo frontend (task-drawer). Sin cambios de payload, backend ni contrato de API.

## Intención y porqué

Las cards de **Control UPS** (`ups-control-form`) y **Control Antivirus**
(`av-control-form`) rompen el lenguaje visual del resto del drawer: son
rectángulos grises y planos (`background: var(--card)`, borde 1px, sin acento).
En UPS, además, los selects "no reaccionan" al cambiar de estado porque las
clases `mf-sel--*` solo pintan fondo y texto, sin borde, y la card entera nunca
cambia de color. Resultado: una tarea que debería gritar "hay una batería a
reemplazar" se ve igual que una tarea sin novedad.

La card de **QNAP** (`qnap-device-card`) es la referencia aprobada: fondo
transparente con franja de acento a la izquierda, reacción de toda la card a su
`cardHealth` (warn/crit), badge de estado reactivo en el header y selects que
pintan fondo **+ borde + texto**. Este diseño porta ese patrón a UPS y AV.

## Objetivos

- Portar el patrón de shell de QNAP a UPS y AV: franja de acento + reacción
  warn/crit de toda la card + badge de estado reactivo en header.
- Que el estado de cada unidad/licencia se lea de un vistazo, sin abrir cada
  select.
- Que los selects de UPS reaccionen de forma clara (sumar `outline-color`).
- Mantener consistencia estricta con el design system (tokens, no colores
  inventados).

## No-objetivos / anti-objetivos

- No tocar el payload, los DTOs, ni la lógica de desvíos del backend.
- No cambiar qué campos se cargan ni el flujo de guardado/completado.
- No introducir `::ng-deep` (coloreo siempre vía CSS custom properties + `ngClass`).
- No mezclar motores de tabla ni agregar Ag-Grid.
- No "mejorar de paso" el form de AV más allá del shell reactivo: ya enciende por
  dentro (pills, barra de uso, inputs numéricos) y eso se respeta tal cual.

## Restricciones

- Angular sin standalone components; Angular Material en todo elemento interactivo.
- `mat-form-field` `appearance="outline"`, altura global 32px (no sobrescribir).
- TDD: test antes que implementación; specs con `NoopAnimationsModule` + módulos
  Material usados.
- Un archivo a la vez, con confirmación entre archivos.

## Aproximación elegida

Única vía sensata: **replicar el patrón de `qnap-device-card`** en ambos forms.
Se descartaron:

- *Solo reforzar el coloreo de selects de UPS* — resuelve media queja (los
  selects) pero deja las cards planas y grises, que es el reclamo principal.
- *Crear un componente `shared/` de card reactiva y refactorizar QNAP + UPS + AV*
  — más limpio a futuro, pero QNAP, UPS y AV tienen cuerpos muy distintos
  (secciones vs filas vs pasos) y el denominador común es básicamente shell +
  `cardHealth` + badge. El refactor transversal excede lo pedido y arriesga
  regresiones en QNAP, que hoy funciona. Queda anotado como posible extracción
  futura (`shared/components/device-card-shell`) si aparece un tercer consumidor.

## Tokens nuevos (`styles/tokens.scss`)

Ni UPS ni AV tienen acento propio hoy (ambos `badge--neutral` en toda la app).
Se agregan a la paleta "por tipo de dispositivo":

```scss
--ups: #f5a623;  --ups-bg: rgba(245, 166,  35, 0.12);  --ups-bd: rgba(245, 166,  35, 0.25);
--av:  #d946ef;  --av-bg:  rgba(217,  70, 239, 0.12);  --av-bd:  rgba(217,  70, 239, 0.25);
```

- `--ups` ámbar-dorado = energía/batería. **Tradeoff:** queda cerca de `--warn`
  (ámbar). Se mitiga porque la franja idle es 3px y el estado warn recolorea
  borde + tinte de toda la card; aun así, si se prefiere despegarlo del warn, es
  cambiar un hex.
- `--av` fucsia = seguridad/escudo. Distinto de crit/warn/ok y de todos los
  acentos existentes.

## Shell reactivo (idéntico patrón a `.qdc`)

Para `.ups-unit` y `.av-lic`:

```scss
background: transparent;
border: 1px solid var(--border);
border-left: 3px solid var(--ups);   // o var(--av)

&.--warn { border-color: var(--warn-bd); border-left-color: var(--warn);
           background: color-mix(in srgb, var(--warn) 3%, transparent); }
&.--crit { border-color: var(--crit-bd); border-left-color: var(--crit);
           background: color-mix(in srgb, var(--crit) 3%, transparent); }
```

El header pierde el borde inferior plano actual y suma, junto a los chips de
referencia InfraDoc (que quedan neutrales), un **badge de estado reactivo**
(dot + label) según `cardHealth`.

## Modelo de salud por card

### UPS — `cardHealth(i): 'ok' | 'warn' | 'crit'`

- **crit** si en esa unidad: `batteryState === 'replace'` **o**
  `alarmsPresent === true` **o** `loadState === 'overloaded'` **o**
  `commState === 'down'`.
- **warn** si `batteryState === 'degraded'`.
- **ok** en cualquier otro caso (incluye campos sin cargar → badge "sin datos"
  neutral, no ok).

Badge de header: "OK" / "Revisar" (warn) / "Crítico" (crit) / "—" (sin cargar).

Además: a las clases `mf-sel--ok/warn/crit` se les suma
`--mdc-outlined-text-field-outline-color` (como `qdc-sel--*`), para que el select
cambie de borde y no solo de fondo.

### AV — `cardHealth(i): 'ok' | 'warn' | 'crit'`

Reutiliza lo ya calculado, sin nueva lógica de negocio: el **peor estado** entre
`usagePill`, `offlinePill` y `outdatedPill` de esa licencia
(`p-crit` → crit, `p-warn` → warn, resto → ok). Mapea 1:1 con las señales que ya
muestra el resumen.

Badge de header: refleja ese peor estado.

## Qué queda a criterio del implementador

- Nombres exactos de getters/clases CSS siguiendo la convención de cada archivo
  (`ups-*`, `av-*`).
- Texto exacto de los labels del badge de estado (cortos, español).
- Orden de los chips en el header (acento/estado primero, referencia después).

## Testing

- `ups-control-form.component.spec.ts`: `cardHealth` por combinación de estados
  (replace/alarms/overloaded/down → crit; degraded → warn; vacío → ok/sin datos);
  clase de select incluye outline en cada estado.
- `av-control-form.component.spec.ts`: `cardHealth` = peor de las tres pills.
- Ambas: que la clase `--warn`/`--crit` se aplique al contenedor de la
  unidad/licencia correcta.
- Correr solo estos specs (Karma/Jasmine); los 111 fallos pre-existentes de
  HttpClient en specs ajenos no cuentan.

## Archivos afectados

- `styles/tokens.scss` (tokens nuevos)
- `ups-control-form.component.{ts,html,scss,spec.ts}`
- `av-control-form.component.{ts,html,scss,spec.ts}`
