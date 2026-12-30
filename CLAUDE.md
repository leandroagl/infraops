# InfraOps — Contexto de desarrollo para Claude Code

## Qué es este sistema

InfraOps es el sistema de orquestación de trabajo interno de **ONDRA**, un MSP
argentino de ~20 empleados. Reemplaza planillas Excel para coordinar tareas técnicas
recurrentes: mantenimientos de servidores, visitas a clientes, controles de UPS,
control de antivirus, e inventario de parque informático.

**InfraOps NO es:**
- Un sistema de tickets general (eso es Odoo)
- Un sistema de documentación de infraestructura (eso es InfraDoc)
- Un reemplazo de ManageEngine

Su valor está en hacer visible, trazable y medible el trabajo técnico recurrente
que hoy se coordina manualmente en planillas.

---

## Equipo y roles

| Persona | Rol en ONDRA | Rol en InfraOps |
|---|---|---|
| Pepe, Marce | Socios administradores técnicos | `ADMIN` |
| Omar | Coordinador de operaciones | `ADMIN` |
| El Pana | Team Leader / Técnico SR | `TL` |
| Leando (yo) | Technical Owner | `ADMIN` |
| Lau | Coordinadora del equipo | `COORDINATOR` |
| Valen | Técnico SSR | `TECHNICIAN` |
| Enzo, Tow, Santi, Gian | Técnicos JR | `TECHNICIAN` |
| `ondrabot@ondra.com.ar` | Tele de la oficina (dashboard) | `DISPLAY` |

---

## Stack técnico

```
Backend:   NestJS 12 · REST · TypeORM 1.x · PostgreSQL · TypeScript 6 — los paquetes de Nest son ESM-only y la app sigue
           en CommonJS (require(esm), Node 24): Jest corre con `--experimental-vm-modules` → usar `npm test -- <filtro>`,
           nunca `npx jest` a secas (falla con "Must use import to load ES Module")
Frontend:  Angular 22 · Angular Material 22 (tema M2, sin M3) · NgModules con `standalone: false` · control flow `@if/@for` ·
           zone.js (`ChangeDetectionStrategy.Eager`) · Node 24 LTS (Angular 22 pide ^22.22.3 || ^24.15) · Ag-Grid no instalado
Deploy:    Docker Compose · VMware ESXi (autohosteado ONDRA) — contenedores sin caps (`x-hardening`), backend → DB con rol `infraops_app` sin superusuario (`db/init/10-app-role.sh`), healthcheck `GET /health`, `pg_dump` nocturno (`db-backup`, 03:00, 14 días en `./backups/db`)
Auth:      JWT · Guards por rol
TDD:       Jest (backend) · Karma + Jasmine (frontend, builder `@angular/build:karma`)
```

---

## Convenciones de código

- **Idioma del código:** inglés (variables, funciones, clases, archivos)
- **Idioma de la documentación y commits:** español
- **TDD obligatorio:** siempre el test antes que la implementación
- **Un archivo a la vez:** no generar múltiples archivos sin confirmación entre cada uno
- **Sin código especulativo:** si algo no está definido, preguntar antes de asumir
- **Simplicidad sobre over-engineering:** soluciones mantenibles por cualquier técnico del equipo
- **Sin standalone components** en Angular salvo que haya una razón técnica concreta
- **Componentes reutilizables:** antes de implementar cualquier componente, revisar si la lógica ya existe o puede extraerse a `shared/` — no duplicar
- **Entidades = base real:** las migraciones se escriben a mano; la entidad tiene que describir exactamente lo que crea la
  migración (nombres de FK/UQ/CK/índices, `timestamptz`, `enumName` de enums compartidos, `@ForeignKey` si no hay relación).
  Después de tocar una entidad o una migración, `cd backend && npm run migration:check` tiene que salir sin drift (exit 0)

---

## Estructura del backend (NestJS)

```
backend/src/
├── auth/              # JWT, login, guards, decorators de rol
├── users/             # Entidad User, roles, gestión interna, avatar upload
├── clients/           # Entidad Client (~35 clientes activos)
├── technicians/       # Entidad Technician (relación con User)
├── tasks/             # MaintenanceTask + TaskStatus, transiciones validadas
│                      # `task_history`: una fila por cambio de estado o de técnico (quién y cuándo; user null = automático). Base para métricas
├── team/              # Equipo (`/equipo`): ficha mensual por técnico, solo lectura (ADMIN/TL/COORDINATOR). Reglas en `team-sheet.builder.ts`
├── maintenance-logs/  # MaintenanceLog + payload jsonb por tipo
├── schedules/         # Generación mensual de tareas, cierre automático de mes anterior (UI: Admin → Mantenimientos → Planificación)
│                      # Generación en segundo plano (`startGeneration`, estado en memoria → `GET /schedules/generation`); re-ejecutarla
│                      # completa lo que falta. `TaskNotApplicableException` = no corresponde al cliente; otro error = problema a corregir.
│                      # `schedules/dev/*` (limpiar ciclo / simular cambio de mes): solo desarrollo, `DevCycleGuard` da 404 sin NODE_ENV=development + ALLOW_TASK_RESET=true
│                      # VEEAM_BACKUP requiere fila en `veeam_client_configs` (deshabilitada = control manual), no NAS
├── task-config/       # Configuración por TaskType: tags Odoo, tiempos, descripciones
├── notifications/     # Vencimientos (lectura InfraDoc + apertura de tickets); la vista es la fuente EXPIRATION de Monitoreo
├── expiration-settings/ # Config por tipo de vencimiento (tabla expiration_type_settings)
├── prtg/              # Mapeo probe↔cliente y sensores silenciados (Admin → PRTG); el poll vive en monitoring/prtg
├── integration-config/# Credenciales Odoo/InfraDoc/VMware cifradas en DB (AES-256-GCM)
├── integrations/
│   ├── infradoc/      # Lectura de inventario de infraestructura
│   ├── odoo/          # Apertura/cierre de tickets, timesheet, tags por TaskType
│   ├── veeam/         # Estado de jobs de backup de los servidores Veeam de clientes
│   ├── jetbackup/     # Jobs y estado de ejecución de JetBackup 5 (WHM de ONDRA)
│   ├── prtg/          # Sensores en alarma y probes de PRTG (solo lectura)
│   └── vmware/        # Health check de hosts ESXi
└── common/            # Guards, decorators, DTOs compartidos, interceptors
```

**Orden de desarrollo:**
1. `auth` + `users` → 2. `clients` → 3. `technicians` → 4. `tasks` → 5. `maintenance-logs` → 6. `ups` → 7. `notifications` → 8. `integrations`

---

## Entidades principales

### User
```typescript
id, email, passwordHash, role: UserRole, 
technicianId?: FK, isActive: boolean, createdAt
```

### UserRole (enum)
```typescript
ADMIN | TL | TECHNICIAN | COORDINATOR | DISPLAY
```

**Sesión (todos los roles):** access JWT de 15 min **solo en memoria** del front + refresh en cookie HttpOnly
`refresh_token` (`backend/src/auth/sessions`, tabla `refresh_tokens`, solo hash). `POST /auth/refresh` rota el refresh
cuando le quedan < 24 h; reusar uno ya rotado (pasados 30 s de gracia) revoca todas las sesiones del usuario y audita
`TOKEN_REUSE`. El `JwtInterceptor` renueva ante un 401 (un único refresh en vuelo, reintenta una vez) y `initAuth`
(APP_INITIALIZER) pide un access al recargar. Logout = solo ese dispositivo; desactivar, cambiar rol, resetear o cambiar
contraseña y "Cerrar sesiones" (`POST /users/:id/revoke-sessions`) cortan todos. `mustChangePassword` (usuario nuevo / reseteado) se exige en backend: `JwtAuthGuard` responde 403 `PASSWORD_CHANGE_REQUIRED` salvo en endpoints `@PasswordChangeAllowed()` (hoy solo `change-password`). Política: ≥10 caracteres con letra y número (`ChangePasswordDto`), distinta de la actual y sin la parte local del email (`AuthService`); el front replica las dos primeras.
Login con bloqueo (10 fallos → 5/15/60 min)
y rate limit; todo queda en `audit_logs` (Admin → Auditoría).

**`DISPLAY` (pantallas/teles):** mismo esquema, pero su refresh no vence; revocable desactivando el usuario o con "Cerrar sesiones".
Acceso **cerrado por defecto**: `JwtAuthGuard` responde 403 a DISPLAY salvo en endpoints marcados con
`@DisplayAllowed()` (hoy `GET /dashboard/stats`, `POST /auth/change-password`; `/auth/refresh` y `/auth/logout` no usan guard).
En el frontend solo ve `/dashboard`, sin sidenav ni polling de notificaciones, y si el refresh es rechazado no lo expulsa
al login (el dashboard muestra "Sesión expirada" sobre los últimos datos).

### Client
```typescript
id, name, isActive, createdAt
// Infraestructura detallada viene de InfraDoc API en tiempo real, no cacheada
```

### MaintenanceTask
```typescript
id, clientId, technicianId, type: TaskType, status: TaskStatus,
scheduledDate, completedDate, odooTicketId?, createdAt
```

### TaskType (enum)
```typescript
SERVER_HOST_MAINTENANCE | WINDOWS_DOMAIN_MAINTENANCE | QNAP_MAINTENANCE |
VEEAM_BACKUP | ROUTER_MAINTENANCE | TERMINAL_MAINTENANCE | SITE_VISIT |
AV_CONTROL | UPS_CONTROL | ENDPOINT_INVENTORY
```

### TaskStatus (enum)
```typescript
PENDING | IN_PROGRESS | DONE | ESCALATED | NOT_DONE
```

### MaintenanceLog
```typescript
id, taskId, technicianId, payload: jsonb, // estructura variable por TaskType
registeredAt, notes?
```

---

## Reglas de negocio críticas

1. **Ticket Odoo siempre primero:** ante cualquier error detectado, se abre ticket
   en Odoo ANTES de intentar resolver o escalar. Nunca al revés.

2. **Escalada en el mismo ticket:** no se crea un ticket nuevo al escalar. El ticket
   existente se reasigna al técnico senior.

3. **InfraDoc como fuente de inventario:** los datos de infraestructura de cada cliente
   se consultan a InfraDoc API en el momento de abrir la tarea. No se cachean en la DB
   de InfraOps.

4. **Asignación fija por defecto:** cada cliente tiene un técnico asignado por defecto
   para cada tipo de tarea. Cualquier rol (ADMIN, TL, TECHNICIAN, COORDINATOR) puede
   asignarse o reasignar una tarea activa desde el drawer, replicando Odoo
   (`PATCH /tasks/:id/technician`; `PATCH /tasks/:id` sigue siendo solo ADMIN/TL).

5. **Alertas de vencimiento:** InfraOps muestra visualmente los vencimientos próximos o
   ya vencidos de licencias, garantías, dominios, certificados y revisiones de Services de
   InfraDoc (`service_review`, campo `service_review_due`) (fuente Vencimientos de `/monitoreo`). Se lee en vivo desde InfraDoc, sin cachear.

6. **Creación automática de tickets por vencimiento:** corre en el cron común de Monitoreo
   (`MonitoringAutoTicketsCron.runExpirations`, 8am), con la misma mecánica que Backups y Red:
   un ítem CRIT/WARN abre ticket en Odoo (sin técnico asignado) si no tiene ticket, entró a la
   ventana después de la corrida anterior (`monitoring_item_first_seen`) y después de que se
   activó su tipo (`auto_ticket_since`). La elegibilidad se resuelve **por tipo** (`detail.type`),
   no por señal: un vencido va al equipo de su tipo. Config por tipo (habilitado/equipo/días/tags/
   textos/tiempo) en la tabla `expiration_type_settings` (no en las credenciales de Odoo), editable
   desde Admin → Automatización → Monitoreo → **Vencimientos** (`GET/PATCH /notifications/config`).
   Un tipo apagado o sin equipo nunca genera ticket; activar o reactivar un tipo resetea
   `auto_ticket_since`, así que no se ticketea el backlog de ese momento. Los días del tipo marcan a
   la vez cuándo se abre el ticket y desde cuándo Monitoreo lo muestra como warning. Cada ticket
   crea también la tarea `EXPIRATION_CONTROL` y la notificación de la campana, y queda registrado
   en `expiration_tickets` (tipo, id de origen InfraDoc, fecha de vencimiento → ticket y tarea),
   que es una **excepción acotada** a la regla 3: no guarda inventario de InfraDoc.

7. **Ficha InfraDoc en mantenimiento de servidores:** el drawer de `SERVER_HOST_MAINTENANCE` muestra
   en vivo qué le falta a la ficha de cada servidor en InfraDoc (mínimo fijo: marca, modelo, SO, serie,
   CPU/RAM/storage, compra, garantía, IP principal, IP BMC, URL VMware, URL BMC, VMs vinculadas) y
   permite **Probar accesos** (el backend lee las URLs de InfraDoc por `assetId`, nunca recibe una URL).
   URLs clasificadas por puerto: VMware **344–348**, BMC **693–699**, pareja `bmc = vmware + 350`.
   Windows = SO "windows…"; **Hyper-V** = tag `Hyper-V` en InfraDoc. El log guarda `docCheck` (solo
   claves de campo, avisos y resultados de accesos: **excepción acotada a la regla 3**, como
   `expiration_tickets`) y setea `tasks.doc_gap_count` → chip "doc incompleta · N" y filtro en `/tasks`.
   No es un TaskStatus ni bloquea el cierre.
   **Inicio y cierre (los cinco tipos con ficha):** al cargar la ficha el drawer manda `PUT /tasks/:id/doc-start` y
   `tasks.doc_gap_start` guarda el máximo de faltantes visto con la tarea abierta. Al completar se relee la ficha
   (`refreshDocCheck()` de cada form: nunca toca lo cargado; si falla o pasan 20 s vale la primera lectura) y, si quedan
   faltantes, el popup los lista y pide un motivo opcional (`doc_gap_reason`). `not_done_reason` guarda el de "No realizada".
   Ambos motivos van con `select: false`: solo los devuelve `/team`. Una tarea cerrada no se reasigna.
   **Routers (`ROUTER_MAINTENANCE`):** mismo patrón con ficha de router (marca, modelo, firmware, compra, IP;
   URL solo UniFi y HA), **par HA MikroTik** por tags `HA Master`/`HA Backup` (probe de CNAME por `assetId`,
   error si ambos resuelven a la misma IP) y **ficha de redes del cliente por sede** (faltantes + errores de
   coherencia: máscara, gateway/DHCP fuera de red, superposición e IP repetida en la misma sede; las redes tipo
   VPN no entran en los cruces porque el pool MikroTik vive dentro de la LAN). Su
   `docCheck` guarda claves + etiquetas con nombres, nunca IPs ni CIDR (misma excepción acotada);
   `doc_gap_count` = faltantes + errores. El checklist de red (toggles) es obligatorio para completar y no
   suma al chip.
   **NAS (`QNAP_MAINTENANCE`):** ficha por NAS (marca, modelo, serie, SO, compra, bahías, discos, útil TB, RAID,
   puertos, IP, MAC, red vinculada, URL), error si discos > bahías, aviso si la URL no usa puerto **808–809**
   (`NAS_PORTS`), probe por `assetId`. Bahías/discos/útil/RAID alimentan el control mensual (respaldo manual si
   faltan); el log guarda `diskCount`/`totalSpaceGB` + `storageSource` (los usan las señales de desvío) y un
   `docCheck` por NAS (claves y probe, misma excepción acotada). `doc_gap_count` = faltantes + errores.
   **UPS (`UPS_CONTROL`):** cada card de control se identifica por marca · modelo · serie · IP (subtítulo) y va precedida por su
   ficha InfraDoc en card propia (`app-ups-doc-card`, mismo armado que NAS: "Ficha InfraDoc" + "Control mensual"; mínimo: marca, modelo, serie, compra, VA, W, bocas, batería instalada, reemplazo de batería, IP, MAC) vía el mismo
   `GET /infradoc/clients/:clientId/ups-assets` (`backend/src/integrations/infradoc/ups-doc`). Aviso (no suma) si el reemplazo de
   batería ya venció. `docCheck` por UPS (solo claves y avisos, misma excepción acotada); `doc_gap_count` = faltantes.
   **Veeam (`VEEAM_BACKUP`):** `GET /tasks/:taskId/veeam-control` (`backend/src/veeam-control`) lee de Veeam jobs,
   retención y puntos de restauración (fulls del mes y último punto por VM; VM → job por `backupId → backup.jobId`,
   backups huérfanos ignorados) y **no interpreta el schedule**. Cruza **V** (nombres de VMware del último log de
   servidores), **B** (Veeam) e **I** (VMs de InfraDoc). **Varios servidores por cliente** (`veeam_client_configs`, uno por fila de
   Admin → Backups): cada uno se lee por separado y se agrupa por servidor (`serverKey = VEEAM:<configId>`, componente
   compartido `app-backup-source-group` también en el drawer de Monitoreo); si uno cae, sus VMs van a fuera de jobs con "Job"
   habilitado (arrastra job del mes pasado) y su grupo muestra "Revisar configuración" (`classifyVeeamError` →
   `shared/utils/veeam-troubleshoot.ts`); si caen todos, modo manual; el servidor Veeam **no se cruza** con InfraDoc (se conecta por FQDN y Veeam
   no expone su IP privada, solo el hostname de Windows, que no coincide). Fulls ≥2/1/0 (API `1.2-rev0` primero: `restorePoint.type` solo viene ahí; sin tipo → `null`), último punto
   crítico >36 h; réplicas aparte; **Agents** desde `/backups` (`WindowsPhysical`, jobId real; "Disk (Imported)" con jobId
   en ceros se ignora); arrastre Agent/Excluida/Sin backup del último log. **Cobertura** por host ESXi en vivo (URL
   VMware de InfraDoc, timeout 10 s; si falla, nombres del último log de servidores). **Prueba de restore** opcional:
   `payload.restoreTest` (`done:false` = sin prueba ese mes), ciclo por cliente calculado de los logs Veeam anteriores
   (completo cuando todas las VMs respaldadas tienen prueba OK); señales de desvío `restoreTestDone` (para cargar el
   tiempo) y `restoreTestWithProblems`; `minFullsInMonth` (numérica, `LT` 2: alguna VM job/agent con 0 o 1 full en el mes). Si Veeam no responde, modo manual. `docCheck.missing` (claves + nombres de VM, nunca IPs: misma excepción
   acotada) → `doc_gap_count`. API documentada en `docs/veeam/api.md` (`npm run veeam:explore`).
   **Windows (`WINDOWS_DOMAIN_MAINTENANCE`):** servidores y DC arrancan en "Sin controlar" (`null`, no es "pendiente"); no se completa
   hasta que cada uno tenga updates + script de reinicio (los DC, además, el JSON de `Get-DCHealthSnapshot.ps1`) o "No se pudo
   controlar" con motivo (`notChecked`, señal de desvío `anyServerNotChecked`). Guardar progreso nunca se bloquea. Los DC van en
   `windows.servers` con `isDc`, y su snapshot en `windows.domainControllers` con `assetId`. Reglas en `windows-control.util.ts`;
   el bloqueo es solo del front. La misma regla vale en `SERVER_HOST_MAINTENANCE` para los hosts Windows (Hyper-V o baremetal, mismo
   `app-windows-control-fields`) y el BMC de cada host (`isBmcComplete`); el control ESXi sin ejecutar no bloquea.

8. **Payload jsonb:** el payload de MaintenanceLog varía según TaskType. Usar jsonb
   en PostgreSQL. No crear tablas separadas por tipo de control.

---

## Flujos de trabajo aprobados

### Flujo mantenimiento de servidores ✅
```
Mes nuevo → TL revisa → Técnico asignado ejecuta y registra controles
(WinServer / QNAP / Router / VMware / Veeam / Métricas)
→ Sin error: DONE
→ Con error: abre ticket Odoo → intenta resolver (cierra ticket) → DONE
           → no puede: escala mismo ticket a senior → senior resuelve → cierra → ESCALATED
```

### Flujo visitas de terminales ✅ (v2)
```
InfraOps genera tarea → TL asigna → Laura coordina fecha con cliente
→ Odoo abre ticket mantenimiento (SLA extendido) → PENDING
→ No concretada (sin horas / cancelada): cierra ticket sin remito + motivo → NOT_DONE
→ Técnico va al cliente → mantenimiento terminales + HDs pendientes
  → Problema sin tiempo: abre nuevo ticket HD remoto → registra en drawer
  → Cierra ticket original con remito → DONE
  → Post-cierre: actualiza métricas + genera reporte
```

---

## Integraciones externas

| Sistema | Dirección | Uso |
|---|---|---|
| InfraDoc | Lectura (API) | Inventario de infraestructura por cliente |
| Odoo | Lectura + escritura (API) | Tickets, métricas de técnicos y clientes. **Resumen diario de SLA** (`backend/src/sla-digest`): chat directo usuario de sistema ↔ técnico con sus tickets vencidos / que vencen hoy + mail a quien tiene la preferencia "por mail". Config en Admin → Automatización → **Resumen SLA** (tabla `sla_digest_settings`, una fila: on/off, hora en pasos de 30 min, días, equipos; default L-V 9:00 con Soporte/Mantenimientos/Laboratorio). Cron cada 15 min (`shouldSendNow`: día habilitado, pasada la hora, no enviado hoy; marca `last_sent_on` antes de enviar). Alcance con `resolveTicketScopeFor(teamIds, doneStageNames)` (el dashboard sigue con sus equipos). "Enviar ahora" solo con `NODE_ENV=development` |
| Veeam | Lectura (API) | Estado de jobs de backup (Monitoreo) y fulls/último punto por VM (control mensual); un servidor por cliente (host/puerto en Admin → Backups, credenciales globales en Integraciones). Ver `docs/veeam/api.md` |
| PRTG | Lectura (API) | Sensores en alarma y probes (fuente PRTG de Monitoreo), poll cada 1 min; URL y token de API en Integraciones, mapeo probe↔cliente en Admin → PRTG. Ver `docs/prtg/api.md` |
| JetBackup | Lectura (API) | Estado de jobs de backup de hosting; un único WHM global (URL/usuario/token en Integraciones), los jobs se asignan a cada cliente en Admin → Backups. Ver `docs/jetbackup/api.md` |

**TLS de integraciones:** agente por request con `tlsAgent(rejectUnauthorized)` (`common/http/tls-agent.ts`), nunca `HttpModule.register` con agente inseguro. InfraDoc, JetBackup y PRTG: check "Aceptar certificado autofirmado" en Integraciones (columna `reject_unauthorized`). Sin verificar a propósito: Veeam, UniFi local y el probe de BMC/ESXi (equipos de clientes autofirmados).

---

## UI — Patrones aprobados

- **Shell sin toolbar:** el sidenav (`core/shell`, 212px) lleva logo + campana, card de usuario (menú perfil/logout) y la nav en
  cards: Operación (Dashboard, Mis tareas, Monitoreo) · Clientes + Equipo (`NavItem.roles`) · Documentación + Admin abajo
  (`navGroups` en `ShellComponent`, mockup `docs/mockups/sidebar-v2.html`). DISPLAY: sin panel, solo el dashboard.
  **Contraíble a íconos (60px)** con el botón `.sb-collapse` del header o la tecla `[` (fuera de inputs); estado en
  `localStorage` (`SIDEBAR_COLLAPSED_KEY`); contraído, cada ítem muestra `matTooltip` a la derecha (`[matTooltipDisabled]="!collapsed"`).
  El margen del contenido lo fija CSS (`.shell--nav/--collapsed`, pisa el inline de Material) para que anime en sync con
  el ancho; transición solo durante el toggle (`shell--animating`). Mockup `docs/mockups/sidebar-v3-collapse.html` (variante D).
  Ítem nuevo de nav → tooltip con el mismo patrón
- **Patrón principal:** Master/Detail Drawer (lista a la izquierda, panel deslizable a la derecha)
- **Tablas:** Ag-Grid **cuando se solicite explícitamente**; `mat-table` para tablas simples o secundarias
- **Todos los componentes interactivos:** Angular Material — sin excepción (ver reglas abajo)
- **Tema:** dark, con variables CSS definidas en los mockups de referencia

### Reactividad de estado — regla obligatoria

**Cuando una acción en un componente hijo cambia el estado de una entidad, el componente padre actualiza su array local inmediatamente, sin recargar desde la API.**

- No llamar a `load()` ni hacer un nuevo request HTTP para reflejar un cambio que ya conocemos.
- Mutar el array local con `tasks[idx] = { ...tasks[idx], status: newStatus }` (inmutable, dispara change detection).
- Si el hijo necesita señalar un cambio de estado, emitir el nuevo estado o la entidad actualizada como `EventEmitter<T>`, no `EventEmitter<void>`.
- Los eventos de "cerrar panel" y "acción completada" deben ser outputs separados para mantener semántica limpia:

```typescript
// ✅ Correcto — semántica separada
@Output() taskCompleted = new EventEmitter<void>(); // acción con cambio de estado
@Output() drawerClosed  = new EventEmitter<void>(); // cierre sin acción

// ❌ Incorrecto — evento sobrecargado
@Output() taskCompleted = new EventEmitter<void>(); // usado para ambas cosas
```

```typescript
// ✅ En el padre — actualización local instantánea
onTaskCompleted(): void {
  const idx = this.tasks.findIndex(t => t.id === this.selectedTask?.id);
  if (idx !== -1) this.tasks[idx] = { ...this.tasks[idx], status: 'DONE' };
  this.closeDrawer();
}

// ❌ Incorrecto — recarga innecesaria
onTaskCompleted(): void {
  this.closeDrawer();
  this.load(); // evitar
}
```

---

## Angular Material — Reglas obligatorias

**Todo elemento interactivo usa Angular Material. No hay excepciones.**
Nunca usar `<input>`, `<select>`, `<textarea>`, `<button>` nativos en templates Angular.

### Formularios

```html
<!-- Inputs de texto y área -->
<mat-form-field appearance="outline" subscriptSizing="dynamic">
  <mat-label>Label</mat-label>
  <input matInput formControlName="field" />
</mat-form-field>

<!-- Select simple -->
<mat-form-field appearance="outline" subscriptSizing="dynamic">
  <mat-label>Label</mat-label>
  <mat-select formControlName="field">
    <mat-option value="x">Opción</mat-option>
  </mat-select>
</mat-form-field>

<!-- Multi-select -->
<mat-select multiple formControlName="field">
  @for (item of items; track item.id) {
    <mat-option [value]="item.id">{{ item.name }}</mat-option>
  }
</mat-select>

<!-- Checkbox -->
<mat-checkbox formControlName="active">Activo</mat-checkbox>
```

**`appearance="outline"` es el único estilo permitido para `mat-form-field`.**
No usar `appearance="fill"` ni `appearance="legacy"`.

### Altura de form fields — regla global del sistema

**Todos los `mat-form-field` del sistema tienen 32px de altura por defecto**, vía regla global en `styles/components.scss` (tokens `--field-h`, `--field-pad`, `--field-radius` en `tokens.scss`).

- **Al crear un nuevo `mat-form-field`, no especificar altura** — viene del global automáticamente.
- **No sobreescribir** `--mat-form-field-container-height` ni `--mat-form-field-container-vertical-padding` en componentes individuales salvo:
  - Filtros ultra-compactos **dentro de headers de tabla** (ej: `.th-filter-field` usa 30px con comentario explicativo).
  - Clases específicas del **task drawer** (`.mf-form-field`, `.mf-srv-ff`, etc.) que tienen su propio sistema de tamaño y color.
- El ancho (`width`) puede variar libremente por componente.

### Botones

```html
<button mat-flat-button color="primary">Guardar</button>
<button mat-stroked-button>Cancelar</button>
<button mat-flat-button color="warn">Eliminar</button>
<button mat-icon-button><mat-icon>close</mat-icon></button>
```

### Coloring semántico en mat-form-field

Usar CSS custom properties con `[ngClass]`, nunca `::ng-deep`:

```scss
mat-form-field.mf-sel--ok   { --mat-form-field-outlined-outline-color: var(--ok);   --mat-select-enabled-trigger-text-color: var(--ok);   }
mat-form-field.mf-sel--warn { --mat-form-field-outlined-outline-color: var(--warn); --mat-select-enabled-trigger-text-color: var(--warn); }
mat-form-field.mf-sel--crit { --mat-form-field-outlined-outline-color: var(--crit); --mat-select-enabled-trigger-text-color: var(--crit); }
```

- Material 22 solo tiene tokens `--mat-*` (los `--mdc-*` ya no existen). Antes de usar un token, verificar que exista en
  `node_modules/@angular/material` (`grep -r "var(--mat-<nombre>"`): un token inexistente no da error, simplemente no aplica.
- El form field outlined **no tiene token de fondo**. Los `--mat-form-field-outlined-container-color` y
  `--mat-select-trigger-text-color` que hay en el código nunca aplicaron (tampoco en v17): pendiente de un fix aparte.

### Control flow — `@for` y `track`

Templates con `@if/@for/@switch` (sin `*ngIf`/`*ngFor` nuevos). En `@for`, `track` por **clave estable** (`id`, `key`,
`name`…) cuando el iterable es un getter o método que arma objetos nuevos en cada llamada: con `track item` (identidad)
se recrea toda la lista en cada change detection (`NG0100` en dev, DOM recreado y foco perdido en prod). `track item`
solo sirve para primitivos o arrays de objetos estables.

### Tablas

- **Ag-Grid** (`ag-grid-angular`, tema `ag-theme-alpine-dark`) → cuando se solicita **explícitamente** o para la tabla principal de una vista con >20 filas, ordenamiento complejo o celdas con renderers custom.
- **`mat-table`** → tablas secundarias, paneles de detalle, listas cortas dentro de un drawer.
- **Nunca `mat-table` cuando ya se definió Ag-Grid** para esa vista — no mezclar ambas en la misma pantalla.

### Módulos por módulo Angular

Importar únicamente los módulos que el template usa. Módulos base requeridos:

| Módulo Angular | Módulos Material obligatorios |
|---|---|
| `auth` | MatFormFieldModule, MatInputModule, MatButtonModule, MatProgressSpinnerModule |
| `admin` | MatFormFieldModule, MatInputModule, MatSelectModule, MatButtonModule, MatDialogModule, MatSnackBarModule, MatMenuModule, MatProgressSpinnerModule |
| `technician` | MatFormFieldModule, MatInputModule, MatSelectModule, MatCheckboxModule, MatButtonModule, MatSnackBarModule |

**Specs:** agregar `NoopAnimationsModule` + todos los módulos Material usados en el template al `TestBed.configureTestingModule`.

### Componentes reutilizables — criterios de extracción

Antes de escribir cualquier componente, evaluar si pertenece a `shared/`:

| Señal | Acción |
|---|---|
| El mismo bloque HTML aparece en 2+ vistas | Extraer a `shared/components/` |
| La lógica de un pipe o formato se repite | Extraer a `shared/pipes/` |
| Un formulario de filtros se usa en múltiples tablas | Componente `FilterBarComponent` en shared |
| Un badge, chip o celda de estado se repite | Componente o directiva en shared |
| Un diálogo de confirmación se usa en más de un módulo | `ConfirmDialogComponent` en shared |

**Estructura de shared:**
```
frontend/src/app/shared/
├── components/   ← componentes visuales reutilizables
├── directives/   ← directivas de comportamiento
├── pipes/        ← transformaciones de datos
└── shared.module.ts
```

Cuando un componente nuevo duplique lógica existente, **refactorizar primero** y luego continuar.

### Cards de drawer — formato único

Toda card dentro de un drawer (Monitoreo, Mis Tareas) usa **`<app-card-shell>`** (`shared/components/card-shell`):
franja lateral de 3px y título con el color del `state` (`ok | warn | crit | info | ha | err`), slots `[badges]`, `[sub]`,
cuerpo (visible con `[expanded]`, colapsable con `[collapsible]`) y `[foot]` (banda de pie con fondo del estado, para
avisos o acciones). Contenido con los estilos globales de `shared/styles/_drawer-cards.scss`:
- `.sec-label` → título de sección con línea (no crear `*-section-lbl` por componente)
- `.kv-grid` (`<dl>`, `dd.num` en mono) → pares etiqueta/valor; `.kv-grid--card` si va fuera de una card

Ya migrado: ficha de estado de Monitoreo, fichas InfraDoc (servidor/router/redes/NAS), banners del task-drawer
(desvíos, vencimiento) y cards de equipo de los forms (QNAP, UPS, licencias AV, router, ESXi, BMC, DC) con
`[collapsible]="false" [expanded]="true"` y `cardState` por componente (`info` = sin datos/sin ejecutar, `err` = control
falló). Nunca fondo `transparent` ni `color-mix(..., transparent)` en cards/filas: tintes sobre `var(--card)`.

### Popups (MatDialog) — formato único

Todo popup usa **`<app-dialog-shell>`** (`shared/components/dialog-shell`, mockup `docs/mockups/dialogs-v1.html`):
header tintado con el color de `intent`, ícono SVG en el slot `[icon]`, `title`, `subtitle`, ✕ (`[closable]="false"` para
ocultarla), cuerpo con scroll propio, `[foot-note]` (texto o acción secundaria a la izquierda del pie) y `[actions]`.
- **Intent = color según intención:** `accent` crear/editar (default) · `ok` confirmación positiva · `warn` acción con efecto
  en Odoo · `crit` borrar · color del tipo (`typeIntent(taskType)`, `bkp`, `net`…) cuando el popup es de un tipo/dispositivo.
- **Tamaño** solo por `panelClass` en `dialog.open()`: `dlg-sm` 420 (confirmaciones) · `dlg-md` 560 (forms cortos) ·
  `dlg-lg` 760 (configuración), siempre con `maxWidth: '92vw'`. Nunca `width:` a mano.
- **Campos en grilla** `.dlg-grid` de 12 columnas (`.c3 .c4 .c6 .c8 .c9 .c12`): cada campo ocupa lo que necesita;
  secciones con `.sec-label`; avisos con `.dlg-callout--warn|crit`.
- **Botones:** Cancelar `mat-stroked-button`; primario `mat-flat-button class="dlg-primary"` (toma el color de ok/warn/crit,
  si no accent). Confirmaciones genéricas → `ConfirmDialogComponent` (`confirmLabel`, `intent`).

### Motion — sutil y amigable

Tokens `--dur-fast` 140ms · `--dur` 200ms · `--ease-out` (`tokens.scss`); los mismos valores en `MOTION` de
`shared/animations/motion.ts` (Angular animations no lee CSS vars). `prefers-reduced-motion` apaga todo (regla en `reset.scss`
+ `@.disabled` en `AdminLayoutComponent`).
- **Sección/tab de Admin:** fade + 4px por CSS (`components.scss`, acotado a `app-admin-layout`); tabs siguen con `animationDuration="0"`.
- **Card colapsable:** cuerpo `@if (open) { <div @expandCollapse>…</div> }` (la animación va en un elemento real, no `ng-container`).
- **Lista filtrable:** contenedor `@listHost` (fade al aparecer y bloquea la animación fila por fila en la carga) + filas `@listItem`.
- **Specs:** las filas que salen se quitan al terminar su `:leave` → `await fixture.whenStable(); fixture.detectChanges();` antes de contar.

### Toasts — formato único

Todo aviso efímero va por **`ToastService`** (`shared/components/toast`): `ok(msg, link?)` · `info` · `warn` · `error`.
**Nunca `MatSnackBar.open` directo.** Abajo al centro; color por intención (franja + fondo tintado + ícono), ✕ para cerrar.
- **Intención:** `ok` acción completada · `error` falló (el mensaje del backend si viene, `err.error?.message ?? fallback`) ·
  `warn` completado con problemas parciales · `info` neutro. Resultados de "probar conexión" → `ok`/`error` según el resultado.
- **Link opcional** `{ label, url }` (abre en otra pestaña): ej. ticket de Odoo recién creado →
  `toast.ok('Ticket creado · Cliente', { label: formatOdooTicketId(id), url: odooUrl.ticketUrl(id) })`.
- Duraciones fijas en el servicio (ok/info 4 s, warn/error 7 s, con link 8 s): no pasar duración.
- **Specs:** espiar `TestBed.inject(ToastService)` (`spyOn(toast, 'error')`) o proveer `jasmine.createSpyObj('ToastService', ['ok', 'error'])`.
- Acciones lentas contra Odoo (abrir ticket): botón deshabilitado con spinner + texto en gerundio ("Abriendo ticket…") y toast al terminar.

### Vistas definidas
- `/tasks` — Vista unificada de tareas por ciclo (todos los roles, comportamiento varía por rol)
  — filtro de Estado incluye "Doc incompleta" (`docIncomplete=true`)
  — filtros recordados en localStorage (`TASKS_FILTERS_KEY`, el mes no)
  — ADMIN/TL ven un banner para generar el ciclo del mes si falta (`<app-cycle-generation variant="banner">`, mismo
  componente compartido que la card del ciclo en Planificación): el TL genera sin entrar a Admin
- `/monitoreo` — Monitoreo unificado (Backups Veeam/JetBackup/Acronis, Red UniFi, Vencimientos, PRTG): KPIs (Críticos, Adv., Sin ticket, Más antiguo), modos
  Activos/Próximos/Todo, solo clientes activos, vista por cliente/lista/tarjetas, drawer con el patrón del task-drawer y "Abrir ticket" manual. Config en `/admin/monitoreo` (ícono de engranaje).
  Reemplazó a `/backups`, `/alertas` y `/notifications` (retiradas: sin pantalla ni endpoints de estado; `BackupsService`/`UnifiAlertsService`
  y `NotificationsService` del backend siguen como services internos de Monitoreo). `/notifications` redirige a
  `/monitoreo?source=EXPIRATION` (Monitoreo escucha `?source=`; la campana usa el mismo link).
  Backend `backend/src/monitoring`. Tablas `monitoring_tickets` (tickets propios de backups),
  `monitoring_source_settings` (equipo/tags por fuente, incl. NETWORK, + `last_synced_at`), `monitoring_signal_rules` y
  `monitoring_signal_client_overrides` (catálogo de señales Backups/Red) y `monitoring_item_first_seen` (solo ids de ítems InfraOps + fechas,
  para no ticketear backlog): `monitoring_tickets` y `monitoring_item_first_seen` son otras **excepciones acotadas** a la regla 3.
  **Fuente PRTG** (`backend/src/monitoring/prtg`, `backend/src/prtg`): poll cada 1 min (`PrtgPollCron`) a una foto en memoria que
  lee la vista; un device con ping Down o un probe sin conexión agrupan lo que cuelga de ellos. Señales `prtg.*` sin umbral de
  sensor (los define PRTG; el número = minutos de filtro de picos, y `prtg.multiple_alerts` agrupa N alertas de un cliente en 3 min, contados desde que pasan el filtro de picos,
  en un ticket). Ticket automático opt-in en dos niveles (señal y probe `prtg_probe_clients.auto_ticket`), ambos apagados por defecto; el probe sin conexión
  respeta solo la señal. **Nunca cierra tickets desde InfraOps:** al recuperarse deja nota ("Recuperado"), un rebote o paso a Down
  suma nota, y la fila de `monitoring_tickets` se libera cuando el ticket se cierra en Odoo (chequeo cada 5 min). "PRTG no
  responde" = aviso en la vista + campana, nunca ticket. Silenciar sensor (ADMIN/TL) → `prtg_muted_sensors`. Tablas
  `prtg_config`, `prtg_probe_clients`, `prtg_muted_sensors`; `monitoring_tickets` suma `recovered_at` y `label` (nombres de PRTG
  para armar el ítem recuperado, no inventario de InfraDoc: otra **excepción acotada** a la regla 3).
  Supone una sola instancia del backend (foto en memoria y guard del cron por proceso).
  Tabs Backups/Red de config = catálogo de señales (toggle, umbral, excepciones por cliente, textos, ticket automático); crons 7:30 backups (lectura en vivo) / Red cada 10 min L–V 9–18 / 8:00 vencimientos (por tipo, config en `expiration_type_settings`); horarios en `monitoring/monitoring-schedules.ts` (también los muestra Admin → Monitoreo, `GET /monitoring/settings/schedules`).
  **Red agrupada por cliente** (`backend/src/monitoring/network`, señal `network.multiple_alerts`, encendida por defecto): alertas de un cliente →
  un ticket; se suman (nota "Se suma") al ticket de Red abierto por InfraOps hace < 2 h; automático solo si la alerta está en curso
  en dos corridas seguidas (WAN recuperada = no abre, solo se suma). Rachas de WAN contiguas = una alerta (`extractWanIssues`).
  `unifi_tickets` suma `closed_at` (ticket cerrado en Odoo → "Ticket #X cerrado · sigue offline", no se reabre solo),
  `recovered_at` (notas "Recuperado"/"Volvió a caer") y `label` (nombres UniFi para la nota; otra **excepción acotada** a la regla 3);
  `UnifiTicketLifecycleService` corre en cada corrida de Red antes de tiquetear.
  `unifi_auto_config` quedó sin uso.
- `/admin` — Panel Admin con sub-nav lateral agrupada (abre en Integraciones):
  - **Plataforma:** Integraciones — credenciales globales cifradas; incluye "Sincronizar ahora" en InfraDoc
    (fuerza el sync de clientes + partners Odoo, que igual corre solo cada 4h)
  - **Automatización:** Mantenimientos (`/admin/mantenimientos`, tabs `?tab=planificacion` (default) = grupo bimestral + técnico por cliente, tira del año y ciclo del mes (ex `/schedules`, que redirige), `?tab=tipos` = config. por tipo de tarea y `?tab=desvio` = Reglas de desvío; `/admin/reglas-desvio` redirige; catálogo de señales del registry: toggle + umbral, tags por tipo, textos por señal y excepciones por cliente; tickets siempre al equipo de Soporte),
    Monitoreo (`/admin/monitoreo`, tabs Backups, Red y PRTG = catálogo de señales como Reglas de desvío (toggle, umbral, excepciones, textos, ticket automático; equipo Odoo en banner; cron 7:30 backups / Red cada 10 min L–V 9–18; componentes compartidos en `features/admin/signal-rules/`), Vencimientos = creación
    automática por tipo; `/admin/alertas`, `/admin/red` y `/admin/vencimientos` redirigen con `?tab=`; helper `shared/utils/query-tabs.ts` sincroniza tab ↔ `?tab=`),
    Resumen SLA (`/admin/resumen-sla`: on/off, hora, días y equipos del resumen diario de SLA por chat de Odoo)
  - **Por cliente:** Backups (una card por proveedor: Veeam = host + puerto; JetBackup = uno o más jobs
    elegidos del WHM, los ya asignados se muestran como "ya configurado"; Acronis = plan), Sites UniFi (`/admin/sites-unifi`), PRTG (`/admin/prtg`: probe↔cliente, ticket automático por probe, sensores silenciados)
  - **Acceso:** Usuarios (el perfil técnico se crea solo con rol TECHNICIAN; chip "Bloqueado hasta" + Desbloquear),
    Auditoría (`/admin/auditoria`, backend `backend/src/audit`: tabla `audit_logs`, `AuditService.log` fire-and-forget,
    filtros + resumen + IPs sospechosas ≥3 fallos/10 min + CSV + purga; integraciones auditadas con `AuditConfigChangeInterceptor`).
    Auditoría tiene tabs (`?tab=accesos|tickets`): **Accesos** (lo anterior, solo ADMIN) y **Tickets Odoo** (ADMIN/TL/COORDINATOR):
    registro de todo ticket que InfraOps abre en Odoo (backend `backend/src/ticket-log`, tabla `odoo_ticket_log`,
    `TicketLogService.record()` fire-and-forget en cada punto de creación: TASK, CYCLE, DEVIATION, BACKUP, NETWORK, EXPIRATION, PRTG;
    `trigger` MANUAL (con usuario) | AUTO | null = historial migrado). Sin estado de Odoo ni purga; solo el nº abre Odoo.
    `AdminGuard` (+ `canActivateChild`): TL/COORDINATOR solo entran a `/admin/auditoria` y el sub-nav les muestra solo eso
  Mapeos por cliente se centralizan en Admin, no en `/clients`. Sección nueva → ubicarla en el grupo que corresponda.
  **Formato único de Admin:** header `dr-*` (`_rules-layout.scss`, ancho completo) + banda resumen + cards `.dr-group`;
  las listas (Backups, Sites UniFi, Usuarios) suman `_admin-list.scss` (filas `.adm-row`, buscador con `matchesSearch`
  de `shared/utils/search.ts`, toggles inline con guardado optimista). Sin `mat-table` en las pantallas de Admin (sí en popups)
- `/clients` — Lista de clientes con horas del abono, columna Atención (críticos de Monitoreo + tareas abiertas del mes) y drawer por
  cliente (`app-client-drawer`): tickets de Odoo y mantenimientos del mes. Mockup `docs/mockups/clientes-v1.html`.
  Estado de horas = `hoursZone` (`client.models.ts`): usado vs. esperado al día del mes, una sola regla para badge, barra, % y KPIs,
  y también para la card de horas del dashboard de la tele.
  Tickets en vivo por `GET /clients/:clientId/odoo-tickets`: busca por `commercial_partner_id` (la mayoría está a nombre de un contacto),
  todos los equipos, abiertos + cerrados del mes en curso (sin cancelados). `/tasks?client=&year=&month=` abre filtrado desde el drawer, sin tocar los filtros guardados.
  No hay páginas por cliente: `/clients/:id` vuelve a la lista
- `/equipo` — Ficha mensual del técnico para la devolución (ADMIN, TL, COORDINATOR; `TeamGuard` + `TEAM_ROLES`): ¿había para documentar?,
  ¿se documentó?, ¿cerró sus tareas?, ¿quedó algo sin controlar?, con la evidencia por tarea. Sin nota, porcentajes ni comparación entre
  técnicos. Cuenta para el asignado al cerrar, sin mirar el rol; arranca en enero de 2027. Mockup `docs/mockups/ficha-tecnico-v1.html`
- `/docs` — Manual de usuario integrado (`frontend/src/assets/docs/*.md` + `docs-sections.ts`), filtrado por rol; grupo
  "Integraciones y conectividad" (todos los roles): qué tiene que existir de cada sistema (usuarios, NAT, servicios), sin datos sensibles
- `/profile` — Perfil del usuario, cambio de contraseña, avatar upload
- `/dashboard` — Dashboard operativo para la tele (único acceso del rol `DISPLAY`)

---

## Archivos de referencia en este proyecto

```
docs/
├── domain-model.md         # Modelo de dominio completo
├── flows/
│   ├── server-maintenance.md
│   └── terminal-visits.md
|── infradoc/ api.md
|── jetbackup/ api.md       # API de JetBackup 5 usada por InfraOps (verificada contra el WHM de ONDRA)
|── odoo/ api.md            # Modelos y campos de Odoo 19 que usa InfraOps + trampas conocidas.
#                             Antes de escribir un dominio nuevo: `cd backend && npm run odoo:explore -- fields|count|sample <modelo>`
├── mockups/                
# HTML mockups de referencia visual
└── REVIEW_RULES.md         # Criterios de revisión de código
```

---

## Workflow de branches — regla de inicio de sesión

**Antes del primer edit de código, proponer crear un branch nuevo si se está sobre `develop`.**

- Proponer el nombre del branch según la feature/fix ya definida en la conversación (ej. `feature/users-abm`, `fix/task-status-update`)
- No hacer el primer edit de código sin antes acordar el branch con el usuario
- Excepción: cambios de documentación, memoria o CLAUDE.md pueden ir directo a develop

---

## Lo que NO hacer

- No generar múltiples archivos sin esperar confirmación
- No asumir requisitos no discutidos — preguntar
- No mezclar lógica de negocio en controllers (va en services)
- No usar `any` en TypeScript salvo casos excepcionales justificados
- No saltear tests — TDD es obligatorio en todo el proyecto
- No cachear datos de InfraDoc en la base de datos de InfraOps
- No crear standalone components en Angular sin justificación explícita
- **No usar elementos HTML nativos en formularios:** prohibido `<input>`, `<select>`, `<textarea>`, `<button>` sueltos en templates Angular — siempre Angular Material
- **No usar `appearance="fill"` ni `appearance="legacy"`** en `mat-form-field` — solo `appearance="outline"`
- **No usar `mat-table` cuando la vista ya tiene Ag-Grid** — no mezclar motores de tabla en la misma pantalla
- **No implementar Ag-Grid si no fue solicitado explícitamente** para esa vista
- **No duplicar lógica de componentes:** si dos componentes hacen lo mismo, extraer a `shared/` antes de continuar

---

## Que proponer?

  - Proponer siempre que sea necesario, la actualización de los archivos CLAUDE.md y README.md
  - Proponer actualizar la página de `frontend/src/assets/docs/` que corresponda siempre que sea necesario (es el manual que muestra `/docs`; `docs/manual-usuario.md` es solo índice)
  - Hay una cadena de mail activa ("Automatización de operaciones técnicas — seguimiento")
    donde se reporta a un stakeholder externo qué procesos manuales pasó a automatizar
    InfraOps. Cuando se implemente una feature nueva que resuelva un flujo que antes era
    manual (no un fix de bug, no un refactor interno, no una mejora de UX menor), proponer
    sumarlo como update a esa cadena: Proceso / Antes vs Ahora / Herramienta (sin
    profundizar técnicamente) / Métrica de impacto (si no hay un número concreto, no
    inventarlo) / Estado.

## Design System — Tokens y convenciones visuales

Tokens completos en `frontend/src/styles/tokens.scss`.
Design system completo en `docs/mockups/design-system.md`.
**Ante cualquier duda de estilo, el mockup en `docs/mockups/` manda. No inventar colores ni estilos fuera de este sistema.**

**Semántica de color:**
- `--crit` → error/vencido · `--warn` → alerta/esta semana · `--ok` → normal/al día
- `--accent` → interactivo/activo · `--srv` → servidores · `--purple` → visitas presenciales

**Tipografía:**
- UI general: `var(--font-ui)` 13px · datos numéricos/IPs/badges: `var(--font-mono)` IBM Plex Mono
- Labels de sección: 9px · uppercase · letter-spacing 0.8px · `var(--tx-lo)`

**Íconos:** SVG inline únicamente — stroke (no fill), `currentColor`, 15×15px sidebar / 14×14px cards.

**Estructura de estilos Angular:** `tokens.scss` → `reset.scss` → `typography.scss` → `components.scss`, todos importados en `styles.scss`.
