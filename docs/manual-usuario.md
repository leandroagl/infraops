# InfraOps — Manual de usuario

> Versión de campo — agosto 2026. El sistema está en desarrollo activo; este documento se actualiza con cada módulo nuevo.

---

## ¿Qué es InfraOps?

InfraOps es el sistema interno de ONDRA para coordinar y registrar el trabajo técnico recurrente: mantenimientos de servidores, visitas a clientes, control de routers, QNAP, Veeam, antivirus y UPS.

Reemplaza las planillas Excel para hacer visible, trazable y medible el trabajo de cada técnico. Está integrado con Odoo (tickets y horas) e InfraDoc (inventario de infraestructura por cliente).

---

## Roles

| Rol | Para quién |
|---|---|
| **ADMIN** | Socios, coordinación de operaciones y Technical Owner |
| **TL** | Team Leader |
| **COORDINATOR** | Coordinación del equipo |
| **TECHNICIAN** | Técnicos |
| **DISPLAY** (Pantalla) | Teles de la oficina: solo ven el dashboard (ver "Pantallas (teles)") |

---

## Primer acceso

### 1. Login

Ingresar con el email y contraseña provisto por el administrador.

### 2. Cambio de contraseña obligatorio

En el primer ingreso el sistema pide cambiar la contraseña. La nueva contraseña queda guardada y es la que se usa de ahí en adelante.

---

## Panel lateral

No hay barra superior: todo vive en el panel de la izquierda.

- **Arriba:** logo e InfraOps, la campana de notificaciones y el botón para **contraer el panel**.
- **Card de usuario:** tu nombre y rol; al hacer click se abre **Mi perfil** / **Cerrar sesión**.
- **Operación** (con el mes en curso): Dashboard, Mis tareas, Monitoreo y Vencimientos.
- **Clientes.**
- **Abajo:** Documentación y Admin.

**Contraer a íconos:** el botón junto a la campana (o la tecla `[`, cuando no estás escribiendo) achica el panel y deja solo los íconos, para ganar espacio en pantalla. Pasando el mouse por un ícono aparece su nombre. Se vuelve a expandir con el mismo botón o la misma tecla, y el navegador recuerda cómo lo dejaste.

Dentro de un cliente, la navegación cambia a Volver a Clientes · Overview · Mantenimientos. La tele de la oficina (rol DISPLAY) ve solo el dashboard a pantalla completa, sin panel.

## Vista de Tareas (ciclo mensual)

Accesible para todos los roles. La vista es única para técnicos, coordinadores y administradores; el comportamiento varía según el rol.

Esta vista reemplaza las vistas separadas de "Panel Admin → Tareas" y "Vista Técnico" del modelo anterior. La ruta es `/tasks`.

### Navegación por ciclo

La vista muestra las tareas de un **mes calendario** (ciclo). El mes activo por defecto es el mes actual.

Las flechas `[< Agosto 2026 >]` en la barra superior permiten navegar a meses anteriores o futuros. Los meses pasados se muestran en modo **solo lectura** con un banner indicador.

### Generar el ciclo del mes (ADMIN / TL)

Si el mes en curso todavía no se generó, ADMIN y TL ven debajo de la barra un banner **"&lt;Mes&gt; todavía no se generó"** con el grupo del mes, los chequeos que bloquean (clientes sin técnico, tipos sin tags de Odoo) y el botón **Generar &lt;mes&gt;**. Al generar, la tabla se recarga con las tareas nuevas y el banner desaparece. Al ADMIN el banner le suma **Ver planificación** (Admin → Mantenimientos → Planificación). Es la misma generación que la de Admin, incluido el cierre automático del mes anterior.

### KPIs y filtros

Encima de la tabla hay una tira de indicadores con cuatro bloques:

| KPI | Qué muestra |
|---|---|
| **Asignadas** | Total de tareas en el ciclo (o del técnico filtrado) |
| **En curso** | Tareas con estado EN CURSO |
| **Pendientes** | Tareas con estado PENDIENTE |
| **Completadas** | Tareas con estado HECHO |

A la derecha: **barra de avance del ciclo** (completadas / total) y badge "Ciclo abierto / Ciclo cerrado".

Los filtros están integrados en la misma barra:

- **Cliente:** select con todos los clientes activos
- **Tipo de tarea:** select (Servidores, Dominio Windows, QNAP, Veeam, Routers, etc.)
- **Estado:** select (Pendiente, En progreso, Hecho, Escalado, No realizado, **Doc incompleta**). "Doc incompleta" muestra las tareas de servidores cerradas con faltantes de documentación en InfraDoc
- **Técnico:** select con todos los técnicos activos

Los filtros se combinan. El botón **"Limpiar"** (aparece cuando hay al menos un filtro activo) restablece todos a la vez.

### Tabla de tareas

Las tareas están **agrupadas por cliente**. Cada grupo muestra:

- **Header de grupo:** nombre del cliente · conteo de tareas · barra de progreso `completadas/total`
- **Filas de tarea** con columnas: Tipo · Técnico · Estado · Ticket Odoo · Notas
- Una tarea de servidores cerrada (Hecho o Escalado) con faltantes de documentación muestra junto al estado el chip **doc incompleta · N**, donde N es la cantidad de faltantes

Hacer clic en una fila abre el **drawer de detalle** desde la derecha.

### Drawer de detalle — Ejecutar una tarea

**Flujo típico:**

1. Hacer clic en la fila de la tarea `PENDIENTE`
2. Presionar **"Iniciar"** → el estado pasa a `EN CURSO` y el ticket Odoo se marca en progreso
3. Completar el formulario de control
4. Presionar **"Guardar progreso"** (opcional, para no perder lo avanzado)
5. Presionar **"Completar tarea"** → ingresar tiempo dedicado → confirmar
6. El estado pasa a `COMPLETADO`, se cierra el ticket en Odoo y se registra el timesheet

**Reasignar una tarea:**

En el header del drawer, el selector **"Técnico"** permite asignarse la tarea o pasársela a otro técnico mientras esté activa (pendiente o en curso). Cualquier rol puede hacerlo, igual que en Odoo; el ticket de Odoo se reasigna al nuevo técnico. Si la reasignación falla, aparece un mensaje de error y el selector vuelve al técnico anterior.

**Si no se puede completar (solo ADMIN y TL):**
- Presionar **"No realizado"** → se abre un diálogo donde se debe ingresar un motivo (obligatorio)
- Al confirmar: se imputan **0:00 hs en Odoo** con el motivo como descripción y el ticket pasa al stage "No realizadas"
- El estado de la tarea queda como `NO REALIZADO` con el motivo registrado

### Permisos por rol

| Acción | TECHNICIAN | TL | COORDINATOR | ADMIN |
|---|---|---|---|---|
| Ver todas las tareas del ciclo | Sí (quitando filtro) | Sí | Sí | Sí |
| Filtro técnico por defecto | Propio | Todos | Todos | Todos |
| Ejecutar / completar tareas | Sí (propias) | Sí | No | Sí |
| Asignarse / reasignar una tarea activa | Sí | Sí | Sí | Sí |
| Botón "Nueva tarea" | No | No | No | Sí |
| Generar el ciclo del mes (banner) | No | Sí | No | Sí |
| Marcar como "No realizado" con motivo | No | Sí | No | Sí |
| Ciclos cerrados | Solo lectura | Solo lectura | Solo lectura | Solo lectura |

COORDINATOR accede en modo solo lectura: puede ver el estado de todas las tareas y el detalle de cada una, pero no puede ejecutar tareas ni modificarlas; la única excepción es asignarse o reasignar tareas.

---

## Tipos de tarea y formularios

### Mantenimiento ESXi (Server Host)

Muestra los hosts ESXi del cliente obtenidos de InfraDoc. Para cada host se registra:
- Estado general del host
- VMs activas / pausadas / con snapshots
- Alertas de datastore
- Observaciones

#### Ficha InfraDoc

Arriba de cada host aparece la **Ficha InfraDoc**: lo que InfraDoc tiene documentado de ese servidor, leído en el momento. Si le falta algo, la ficha abre sola y muestra el chip **doc incompleta · N**. Si está completa, queda colapsada con el chip **doc completa**.

| Grupo | Qué se revisa |
|---|---|
| Encabezado | Marca, modelo y sistema operativo |
| Hardware | Número de serie, CPU, RAM y storage |
| Ciclo | Fecha de compra y vencimiento de garantía |
| VMware / Host | IP de la interfaz principal y URL de acceso a VMware |
| BMC | IP de la interfaz BMC (iLO / iDRAC / xClarity) y URL de acceso al BMC |
| VMs | VMs vinculadas al host en InfraDoc (campo **Host** de la VM) |

- Cada campo vacío figura como **falta**, en rojo.
- **Windows** (sin VMware): la URL de VMware no aplica. Las VMs solo se exigen si el servidor tiene el tag **Hyper-V** en InfraDoc.
- **VMs sin documentar:** si ya ejecutaste el control VMware del host, la ficha lista las VMs que corren en ESXi y no están en InfraDoc. Cada una cuenta como faltante.
- **Convención de URLs:** InfraOps reconoce cada URL por su puerto: **34x** es VMware y **69x** es BMC (pareja 344↔694, 345↔695…). El orden esperado es URL 1 = BMC y URL 2 = VMware. Si están invertidas, o el puerto BMC no es el par del de VMware, aparece un aviso amarillo. Los avisos no cuentan como faltante.
- **Probar accesos:** prueba desde el servidor de InfraOps si cada URL responde. "No responde · revisar NAT" no cuenta como faltante, pero indica que el acceso externo puede estar roto.
- **Abrir en InfraDoc** lleva directo al asset para completar lo que falta.

Al cerrar la tarea se guarda **qué faltaba** y el resultado de los accesos, no los datos de InfraDoc. Una tarea cerrada muestra la ficha tal como quedó al cerrarla.

### Dominio Windows

Muestra los controladores de dominio (DC) del cliente. Para cada DC se registra:
- Estado de replicación
- Estado de servicios (NTDS, NETLOGON, DNS, SYSVOL)
- Espacio en disco del sistema
- Observaciones generales

### QNAP

Por cada NAS del cliente el drawer muestra dos bloques: la **ficha InfraDoc** y el **control mensual**.

#### Ficha InfraDoc

Los datos del NAS en InfraDoc, leídos en el momento. Igual que en servidores y routers, abre sola si hay algo para corregir y muestra el chip **doc incompleta · N** (el mismo chip y el filtro "Doc incompleta" de `/tasks`).

- **Mínimo que tiene que estar cargado:** marca, modelo, serie, SO, fecha de compra, bahías, discos, capacidad útil (TB), RAID, puertos, IP, MAC, red vinculada (la interfaz principal asociada a una red de InfraDoc) y URL.
- **Error** (cuenta en el chip): más discos que bahías.
- **Discos** se carga como texto en InfraDoc: la cantidad sola (`4`) o con el tamaño (`2 x 1.8 TB`, `2x1.8TB + 2x4TB`). InfraOps cuenta los discos de ahí; si no puede interpretarlo, lo toma como faltante.
- **Capacidad bruta** (raw) se muestra como dato informativo: no es obligatoria.
- **Aviso** (no cuenta): la URL usa un puerto fuera de **808–809**.
- **Probar acceso:** el servidor de InfraOps abre la URL del NAS y dice si responde. "No responde" no cuenta como faltante (puede ser el NAT).
- Al cerrar se guarda qué faltaba y el resultado de la prueba, nunca los datos del NAS.

#### Control mensual

- **Bahías, discos, capacidad útil y tipo de RAID** vienen de la ficha y no se cargan a mano.
- **Versión instalada** de firmware se precarga con el SO de la ficha InfraDoc; se puede corregir. Si actualizaste el firmware, acordate de actualizar también el SO en InfraDoc.
- **Discos con error:** se elige entre Disk 1…N (N = discos de la ficha).
- **Espacio utilizado:** el % se calcula contra la capacidad útil de la ficha.
- **Estado RAID** (OK / Degradado / Error) y **firmware** como siempre.
- Si la ficha no tiene discos o capacidad útil, aparecen los campos manuales ("Cantidad de discos", "Espacio útil") con un aviso: cargalos este mes y completá la ficha en InfraDoc.

### Veeam Backup

Al abrir la tarea, InfraOps lee los servidores Veeam del cliente (los de Admin → Backups; puede haber más de uno) y los hosts ESXi, y arma
el control solo. La cadena se sigue revisando en el repositorio como siempre: el drawer ahorra la carga de los números.

De arriba hacia abajo:

- **Documentación:** VMs que faltan en InfraDoc, VMs de InfraDoc que no están ni en Veeam ni en VMware (¿baja o renombre?).
  Suma al chip **doc incompleta · N** de Mis tareas; no bloquea el cierre.
- **Servidores Veeam:** un grupo por servidor con host:puerto, versión y si responde (conectado / no responde /
  deshabilitado), y adentro sus jobs, agents y réplicas. Arriba, pills globales **OK · Warning · Error** y, si hay,
  "N servidor sin respuesta".
- **Revisar configuración:** si un servidor no responde, su grupo muestra la causa probable según el error (nombre que
  no resuelve, timeout/NAT/firewall, conexión rechazada, credenciales, versión sin API REST, deshabilitado en Admin) con
  lo que hay que revisar. El acceso se repara; no hay carga manual de jobs.
- **Jobs (una fila por job):** fuentes **V B I** (VMware · Veeam · InfraDoc), **Fulls del mes** leídos de Veeam,
  **Último punto** y **Retención** (ej. "14 días" o "5 puntos", solo informativa).
  - Fulls: **2 o más** verde · **1** naranja "verificar cadena" · **0** rojo "sin full en el mes". La regla evita
    cadenas interminables de incrementales. Si el Veeam es viejo y no informa el tipo de punto, se ve "–".
  - Último punto: rojo si tiene **más de 36 h** (el job dejó de correr).
  - Un job con **varias VMs** muestra el chip "N VMs"; se abre solo si alguna VM tiene problema.
  - Los jobs **deshabilitados** en Veeam se ven en gris y no cuentan.
- **Agents:** backups de Veeam Agent (ej. un file server físico), con el host y la IP. Los "Disk (Imported)" de la
  consola no se listan.
- **Réplicas:** sección aparte, desplegable por job, sin fulls; solo el último punto y la retención.
- **VMs fuera de jobs:** VMs documentadas en InfraDoc que no están en ningún job (lo que solo existe en VMware, como réplicas o vCLS, no se lista). Elegí **Agent** (y los fulls con la
  botonera 0 · 1 · 2+), **Excluida** (con motivo, obligatorio) o **Sin backup**. La elección se arrastra al mes siguiente.
- **Cobertura:** VMs de InfraDoc agrupadas por host ESXi, con su tag (Job / Agent / Excluida / Sin backup). Los hosts se
  leen en vivo (hasta 10 s); si no responden se usan las VMs del último mantenimiento de servidores ("del mantenimiento del dd/mm").
- **Prueba de restore · opcional:** InfraOps lleva un **ciclo por cliente**: entran las VMs respaldadas (por job o
  Agent) y el ciclo se completa cuando todas tienen una prueba **OK**; ahí arranca el siguiente. La card muestra el
  avance ("Ciclo 2 · 3 de 6 VMs probadas"), las VMs ya probadas en verde y la **sugerida** (la primera pendiente).
  - **Registrar prueba:** VM (viene la sugerida, se puede cambiar), tipo (Archivos / Instant Recovery), qué se
    restauró, restore point usado, duración y resultado **OK / Warning / Error**. Con Warning o Error hay que
    contar qué falló, y la VM no cuenta como probada.
  - Hacer la prueba alarga el mantenimiento: al guardar genera el desvío **"Se hizo la prueba de restore"** para cargar
    el ticket con el tiempo (y **"Prueba de restore con Warning o Error"** si no salió bien). Las dos señales se
    activan en Reglas de desvío.
  - Si no se hace, el log queda marcado "Sin prueba" ese mes, sin desvío.
- **Mientras lee Veeam** (puede tardar): el form muestra "Leyendo Veeam y ESXi…" y Completar / Guardar progreso quedan deshabilitados.
- **Si un servidor no responde y otro sí:** el control sigue automático con los jobs del que respondió. Las VMs del caído
  quedan en **VMs fuera de jobs** con la opción **Job** habilitada (viene marcada si el mes pasado estaban en un job) y
  los fulls se cargan a mano con la botonera.
- **Si ningún servidor responde:** el form vuelve al modo manual de siempre (cobertura y fulls a mano para cada VM),
  con el aviso de revisar configuración en cada servidor.
- **Observaciones**

### Router

Hay una tarea de router por cliente. El drawer tiene, de arriba hacia abajo: la ficha de redes del cliente, las fichas de los routers (y del par HA si hay), los controles del par y el checklist de cada router.

#### Ficha de redes del cliente

Las redes que el cliente tiene cargadas en InfraDoc, leídas en el momento y agrupadas por **sede**. Igual que la ficha de servidores, abre sola si hay algo para corregir y muestra el chip **doc incompleta · N**.

- **Faltantes (rojo, cuentan):** gateway o DNS vacío en redes de usuarios (tipo LAN, Guest, Wireless o Voice); el cliente no tiene ninguna red tipo **WAN** ni ningún equipo **Modem/ONT**; en clientes con 2 o más sedes, una red sin sede.
- **Errores (rojo, cuentan):** máscara que no coincide con el CIDR · gateway o rango DHCP fuera de la red · CIDR inválido · dos redes de la **misma sede** que se pisan · dos equipos de la misma sede con la **misma IP**.
- **Avisos (amarillo, no cuentan):** red LAN sin DHCP (puede ser intencional) · el mismo rango en dos sedes distintas (no es error, pero impide una VPN site-to-site).
- El gateway sale en **verde** cuando es la IP de un router del cliente.
- Las redes tipo **VPN** no cuentan como superpuestas: en MikroTik el pool de la VPN vive dentro del rango de la LAN a propósito.

#### Ficha InfraDoc de cada router

| Tipo | Qué se revisa |
|---|---|
| Todos | Marca, modelo, firmware (campo SO), fecha de compra, IP |
| UniFi | Además, la URL del **site** (site manager) |
| Par HA MikroTik | Además, la URL (**CNAME**) de cada router |

Serie y garantía del router no se piden.

#### Par HA MikroTik

Para que InfraOps reconozca un par HA hay que cargar en InfraDoc el tag **`HA Master`** en uno y **`HA Backup`** en el otro, en la misma sede. Si un router dice "HA" en la descripción pero no tiene el tag, aparece un aviso para taguearlo. Si falta uno de los dos, el que está muestra el faltante **Par HA**.

- **Probar accesos** prueba los dos CNAME desde el servidor de InfraOps y muestra si responden y a qué IP resuelven.
- Si **master y backup resuelven a la misma IP**, es un error (el CNAME de uno no apunta a su router) y suma al chip.
- Controles del par: roles VRRP correctos, prioridad del master mayor que la del backup, misma versión de RouterOS y script de sync sin errores. "Sin script" es solo un aviso.

#### Checklist por router

| Ítem | Opciones | Aplica a |
|---|---|---|
| Firmware | Al día / Actualizado / Pendiente (si es "Actualizado", pide la versión) | todos |
| Backup de config | Sí / No | todos |
| Usuarios VPN deshabilitados | Ninguno / Eliminados / Quedan | MikroTik |
| NAT abiertos al mundo sin address-list | Ninguno / Hay | MikroTik |
| Ambos proveedores activos | Sí / No / 1 solo ISP | todos |

- En MikroTik cada ítem tiene la línea **↳ dónde mirar** en Winbox (por ejemplo `PPP → Secrets` para los usuarios VPN).
- En UniFi, VRRP, usuarios VPN y NAT no aplican porque los gestiona el controller.
- Una respuesta negativa (Pendiente, Quedan, Hay, No, Problema, Con errores) muestra el recordatorio de **abrir el ticket en Odoo antes de resolver o escalar**.
- Para **completar** la tarea hay que responder todos los ítems. **Guardar** no exige nada.
- El checklist no suma al chip de documentación: el chip es solo de InfraDoc.

Al cerrar la tarea se guarda **qué faltaba** y qué errores había (con los nombres de las redes, sedes y equipos), no las IPs ni los datos de InfraDoc. Si InfraDoc no respondía, la tarea se puede cerrar igual, sin ficha.

### Control de antivirus (AV)

Se genera cada dos meses para los clientes que tienen al menos una licencia de seguridad (Kaspersky, Trend, etc.) registrada en InfraDoc. El formulario muestra una tarjeta por cada licencia del cliente (puede haber más de una, por ejemplo durante una migración). El nombre, tipo, asientos contratados y vencimiento de la licencia se leen en vivo de InfraDoc; los conteos los carga el técnico mirando la consola del antivirus.

Para cada licencia se registra, en orden:
1. **Reporte a la consola:** equipos sin reportar (sin conexión hace más de 7 días) con sus hostnames, y equipos dados de baja y eliminados de la consola (liberan licencia).
2. **Licencias vs equipos:** asientos contratados (solo lectura, de InfraDoc) y equipos en consola; una barra muestra el % de uso. Si la licencia es por usuario, un aviso recuerda que el % contra equipos puede no reflejar un exceso real.
3. **Bases / agente:** equipos con bases de firmas desactualizadas.
4. **Detecciones:** elementos limpiados de cuarentena (solo registro).

Más un campo de observaciones generales al final. El vencimiento de cada licencia se muestra solo como dato; las alertas y los tickets por vencimiento siguen saliendo del módulo Vencimientos.

**Desvíos:** al guardar o completar, si algún valor supera los umbrales configurados en Admin (uso de licencias excedido o muy bajo, equipos sin reportar, equipos desactualizados) aparece un banner de **desvío**. El técnico decide **Confirmar y crear ticket** (abre un ticket en Odoo) o **Descartar**. Nunca se crea un ticket automáticamente. Los desvíos ya confirmados quedan en la card **Desvíos resueltos**, con el número de ticket como link directo a Odoo.

### Control de UPS

Se genera junto con el resto del ciclo para los clientes que tienen al menos un equipo de tipo UPS registrado en InfraDoc; los clientes sin UPS se omiten. El formulario muestra una fila por cada UPS del cliente, leída en vivo de InfraDoc, y se controla estado de batería, alarmas, carga conectada y comunicación. Las anomalías se manejan como desvíos, igual que en el resto de los controles.

Cada UPS tiene dos cards, como en los NAS: arriba la **Ficha InfraDoc** y abajo el **Control mensual**. La card del control muestra debajo del nombre **marca · modelo · serie · IP** para distinguir las UPS cuando el cliente tiene más de una. La ficha lleva el chip **doc incompleta · N** si a InfraDoc le faltan datos (arranca abierta en ese caso, colapsada si está completa) y muestra el mínimo que debe tener cargado cada UPS (marca, modelo, serie, compra, capacidad VA, output W, bocas, batería instalada, reemplazo de batería, IP y MAC), marca lo que falta, avisa si la fecha de reemplazo de batería ya pasó y tiene el link para completarla en InfraDoc. Los faltantes no bloquean el cierre, pero la tarea aparece en el filtro "Doc incompleta" de Mis tareas.

---

## Monitoreo (`/monitoreo`, ADMIN / TL / TECHNICIAN / COORDINATOR)

Vista única que junta tres fuentes: **Backups** (Veeam, JetBackup, Acronis), **Red** (alertas UniFi) y **Vencimientos** (licencias, garantías, dominios, certificados). Se lee en vivo; si una fuente no responde aparece el aviso "Sin lectura de X" y el resto sigue funcionando. Solo aparecen clientes **activos** en InfraOps: los archivados (por ejemplo, un lead que dejó de ser cliente) quedan fuera.

> Monitoreo reemplazó a las vistas Backups y Alertas, que ya no existen. `/notifications` (Vencimientos) sigue funcionando en paralelo hasta su retiro.

**KPIs (panel superior):** Críticos, Warnings, Sin ticket y Más viejo.

**Modos:**
- **Activos:** críticos y warnings.
- **Próximos:** ítems fuera del umbral, hasta 45 días (lo que vence más allá no se muestra).
- **Todo:** incluye los que están OK.

**Vista:** *Por cliente* (grupos desplegables), *Lista* o *Tarjetas* (una card por cliente coloreada por su peor estado, como en Backups; el click abre el drawer con la señal más grave y las demás del cliente como relacionadas). **Filtros:** por fuente, "solo sin ticket" y buscador.

**Severidades:**

| Fuente | Crítico | Warning |
|---|---|---|
| Backups | Job Failed | Warning, job sin correr hace más de 48 h o sin ninguna ejecución registrada, sin lectura |
| Red | `wan_down`, `console_offline` | `wan_failover`, `device_offline` |
| Vencimientos | Vencido | Dentro del umbral del tipo (Admin → Monitoreo → Vencimientos, 15 días por defecto) |

Los jobs de backup del mismo cliente con el mismo problema se agrupan (×N) y comparten un único ticket.

**Drawer de detalle:** mismo formato que el de Mis Tareas (cliente arriba; fuente, estado y link al ticket debajo). En backups suma el resumen de jobs (OK / Warning / Error, y "N servidor sin respuesta" si corresponde) como en el mantenimiento Veeam. Muestra el detalle de la fuente (jobs del cliente agrupados por servidor Veeam / JetBackup / Acronis con los afectados resaltados; un servidor caído muestra el aviso "Revisar configuración"; datos de la alerta UniFi; vencimiento con su umbral), "Se resuelve solo cuando…", el ticket y "Más de {cliente}" con el resto de sus ítems.

**Abrir ticket:** botón manual disponible en las tres fuentes. Un ítem que ya tiene ticket no admite otro. Mientras Odoo responde el botón muestra "Abriendo ticket…" (puede tardar unos segundos); al terminar aparece abajo un aviso verde con el número de ticket, que es un link directo a Odoo, y la tabla se actualiza sola, aunque hayas cerrado el panel. El ticket de un backup se marca como resuelto solo cuando el problema desaparece en una lectura OK.

**Configuración (solo ADMIN):** el ícono de engranaje lleva a Admin → Automatización → **Monitoreo**.

---

## Panel Admin

Accesible para roles **ADMIN**, **TL** y **COORDINATOR**.

El Panel Admin tiene un menú lateral con las secciones agrupadas por tipo. `/admin` abre en Integraciones.

| Grupo | Secciones |
|---|---|
| **Plataforma** | Integraciones (credenciales globales) |
| **Automatización** | Mantenimientos (Planificación, Tipos de tarea, Reglas de desvío), Monitoreo (Backups, Red, Vencimientos) |
| **Por cliente** | Backups, Sites UniFi |
| **Acceso** | Usuarios |

 La gestión de tareas se hace desde la vista `/tasks` (ver sección anterior), y el listado de vencimientos desde `/notifications` (ver más abajo) — ambas accesibles desde la barra de navegación principal, no desde el Panel Admin.

### Usuarios

Gestión de los usuarios del sistema (solo **ADMIN**).

- **Ver lista:** una card con todos los usuarios (activos e inactivos, estos atenuados): rol, si tienen perfil técnico y estado. Arriba, el resumen (total · activos · inactivos) y un buscador por nombre, email o rol. Tu propio usuario aparece marcado "vos" y sin menú.
- **Menú ⋮ de cada fila:** Editar · Activar/Desactivar · Resetear contraseña · Eliminar
- **Nuevo usuario:** genera el usuario con contraseña temporal automática (se muestra una sola vez)
- **Editar:** cambiar nombre, rol, estado activo

### Pantallas (teles)

Para mostrar el dashboard en una tele se usa un usuario con rol **Pantalla (solo dashboard)**, por ejemplo `ondrabot@ondra.com.ar`.

- **Sesión de 365 días:** a diferencia del resto (24 h), la tele no se desloguea sola. El rol nuevo aplica desde el próximo login: después de cambiarle el rol, cerrá sesión en la tele y volvé a entrar.
- **Solo dashboard:** no ve el menú lateral, la campana ni otras pantallas; cualquier otra dirección lo devuelve al dashboard.
- **Si la sesión vence o se revoca:** la tele no salta al login. Sigue mostrando los últimos datos con una franja roja "Sesión expirada" y un botón **Iniciar sesión**. Si se corta la red o el servidor, muestra "reconectando…" y se recupera sola.
- **Revocar el acceso:** desactivar el usuario en Admin → Usuarios corta la sesión de inmediato.
- **Ojo con "Cerrar sesión":** cierra la sesión del usuario en **todos** los dispositivos. Si el mismo usuario está en dos teles, cerrar sesión en una deja la otra con "Sesión expirada".

### Técnicos

El perfil de técnico se crea automáticamente al crear un usuario con rol **TECHNICIAN** o al cambiarle el rol a TECHNICIAN. No hace falta darlo de alta aparte.

Si a un técnico se le cambia el rol, conserva su perfil técnico con sus clientes asignados y su historial; si vuelve a ser TECHNICIAN, retoma el mismo perfil. Un usuario con historial como técnico no se puede eliminar: desactivalo.

### Alertas de vencimiento (`/notifications`, accesible a todos los roles)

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

Para **ADMIN**, un ícono de engranaje en la barra superior abre Admin → Monitoreo, tab Vencimientos (ver más abajo).

### Configuración de Mantenimientos (Admin → Automatización → **Mantenimientos**, solo ADMIN)

Tiene tres tabs: **Planificación** (ver más abajo), **Tipos de tarea** y **Reglas de desvío**. La URL recuerda el tab abierto (`?tab=planificacion` / `?tab=tipos` / `?tab=desvio`); sin `?tab=` abre Planificación. El engranaje de `/tasks` abre directo Tipos de tarea.

**Tipos de tarea:** configura, por tipo de tarea de mantenimiento, el tiempo predefinido que se imputa en Odoo al cerrar la tarea, los tags de Odoo que se aplican al ticket, y las descripciones de ticket y timesheet (si se dejan vacías, se usa el texto estándar de ese tipo de tarea).

Para **Mantenimiento de hosts VMware/BMC** se configuran además los **hosts ONDRA**: servidores propios de ONDRA que se excluyen del mantenimiento de clientes y se asignan al cliente interno.

### Reglas de desvío (Admin → Automatización → Mantenimientos → tab **Reglas de desvío**, solo ADMIN)

La dirección vieja `/admin/reglas-desvio` redirige a este tab.

Catálogo de las señales que puede detectar cada control (QNAP, Veeam, Windows/AD, UPS, Antivirus). Cuando una señal activa se cumple, el drawer muestra un **ticket sugerido** (ver "Desvíos" en Tipos de tarea) y el técnico decide si lo confirma o lo descarta.

- **Equipo:** los tickets de desvío siempre se abren en el equipo de **Soporte** configurado en Integraciones → Odoo. Si no está configurado, la pantalla lo avisa y confirmar un desvío da error.
- **Por tipo de tarea:** cada bloque muestra cuántas señales están activas y los **tags** de Odoo que se aplican a todos sus tickets.
- **Por señal:** el interruptor la activa o la apaga. En las señales numéricas se edita el umbral dentro de la frase (por ejemplo "Espacio usado llega a **90** % o más"); se guarda solo al salir del campo o con Enter. Las señales nuevas aparecen apagadas.
- **Textos del ticket (lápiz):** título y descripción. Si se dejan vacíos se usa el texto predeterminado. Se pueden usar las variables `{cliente}`, `{tipo}`, `{señal}`, `{valor}` y `{umbral}`. La descripción del ticket es solo el texto cargado (el predeterminado ya incluye la señal y el valor detectado). "Restaurar predeterminados" vuelve a los textos estándar.
- **Excepciones por cliente:** desde el botón "Excepciones" de cada señal se puede definir, para un cliente puntual, **otro umbral** o **no aplicar** la señal. Una excepción no activa una señal que está apagada para todos.

Las señales en sí (qué se controla y cómo se calcula) se definen en el código; desde esta pantalla solo se configuran.

### Monitoreo (Admin → Automatización → **Monitoreo**, solo ADMIN)

Junta la configuración de las tres fuentes de `/monitoreo` en tabs. Las rutas viejas (`/admin/alertas`, `/admin/red`, `/admin/vencimientos`) redirigen al tab correspondiente.

- **Backups** y **Red:** catálogo de señales (ver abajo).
- **Vencimientos:** creación automática de tickets por tipo (ver "Configuración de Vencimientos").

Qué clientes entran en cada fuente se sigue definiendo en "Por cliente": Backups (servidores/jobs por cliente) y Sites UniFi.

### Señales y tickets automáticos de Backups y Red (Admin → Monitoreo → **Backups** / **Red**, solo ADMIN)

Ambos tabs funcionan igual que Reglas de desvío. Arriba hay un banner con el **equipo de Odoo** donde se abren los tickets ("Soporte (por defecto)"). Debajo, una tarjeta por fuente, con sus tags y un contador "N de M activas". Cada señal es una fila:

- **Interruptor:** activa o apaga la señal. Si está apagada, no aparece en `/monitoreo`.
- **Umbral:** va dentro de la frase. Hoy solo `backup.stale` lo tiene: "Un job no corre hace más de N h" (48 por defecto).
- **Excepciones:** para un cliente puntual, otro umbral o "no aplicar".
- **Textos del ticket (lápiz):** título y descripción; vacío = texto predeterminado. Variables: `{cliente}`, `{señal}` y `{detalle}`. Predeterminados: `[Backup] {cliente}: {señal}` / `[UniFi] {cliente}: {señal}`, con descripción `{detalle}`.
- **Ticket automático:** abre el ticket solo, sin técnico asignado. Viene apagado.

**Señales de Backups:** job fallido, job con advertencia, job que no corre hace más de N h, y sin datos de backup.
**Señales de Red:** WAN caída, consola UniFi offline, WAN en failover y dispositivo de red offline.

Una señal sin configuración está activa y sin ticket automático.

**Cómo corren los tickets automáticos:**

- Cron diario: **7:30 para Backups** (lectura en vivo) y **8:00 para Red**. El de Red reemplaza al formulario anterior (habilitar / severidades / equipo), que se eliminó; la configuración previa se migró por señal.
- Sin alud: al activar "Ticket automático" solo se abren tickets para problemas que aparezcan después, nunca para lo que ya estaba activo.
- Un ticket por incidente: si alguien cierra el ticket y el problema sigue, no se abre otro. Si el problema se resuelve y vuelve, sí se puede abrir uno nuevo.
- Si Odoo falla, se reintenta en la próxima corrida.

**Qué no genera ticket automático (importante):**

- Los problemas que aparecen **entre que se activa "Ticket automático" y la próxima corrida del cron** no se ticketean; solo cuentan los que aparezcan a partir de esa corrida.
- En **Red**, si una alerta de un dispositivo o consola se resuelve y vuelve con la misma alerta, conserva su ticket anterior (no se abre otro).
- **Bajar un umbral** hace que los ítems que ahora coinciden cuenten como nuevos, y por lo tanto pueden generar ticket.
- **Volver a activar una señal o una excepción** no ticketea lo que ya estaba activo en ese momento; solo lo que aparezca después.
- Una caída transitoria de la lectura (cliente sin conexión con su servidor de backup) no reinicia la protección: al volver, los problemas viejos siguen sin ticket.
- Si la descripción personalizada no incluye `{detalle}`, el detalle del problema se agrega igual al final del ticket.

### Sites UniFi (Admin → Por cliente → **Sites UniFi**, solo ADMIN)

Asocia uno o más sites de UniFi a cada cliente, para que sus alertas de red aparezcan en `/monitoreo`. Las credenciales del controlador UniFi se configuran en Integraciones.

Se ve como una card con una fila por site (cliente, nombre e id del site). El toggle de cada fila lo habilita o deshabilita al instante; arriba hay un resumen (sites · clientes · deshabilitados) y un buscador por cliente o site.

### Configuración de Vencimientos (Admin → Monitoreo → **Vencimientos**, solo ADMIN)

Controla la creación automática de tickets en Odoo para vencimientos próximos. Un cron corre todos los días a las 8am y revisa, **por tipo de vencimiento**, si hay algo dentro de la ventana configurada sin ticket creado todavía.

Mismo formato que las tabs Backups y Red: una fila por tipo (Garantía, Certificado, Dominio, Licencia). El toggle, los días ("Abrir ticket N días antes") y el equipo se guardan al cambiarlos ("Cambios guardados" arriba a la derecha); el lápiz abre el popup con el resto (nombre de la tarea, tiempo, tags y textos). La fila muestra chips con la cantidad de tags, el tiempo y "texto propio" si hay nombre o textos personalizados.

| Campo | Descripción |
|---|---|
| Habilitado | Si está apagado, ese tipo nunca genera ticket automático, sin importar el resto de la config |
| Equipo Odoo | A qué equipo (`team_id`) va el ticket. Obligatorio si el tipo está habilitado: no se puede activar un tipo sin equipo ni quitarle el equipo a uno activo |
| Días | Con cuántos días de anticipación al vencimiento se crea el ticket |
| Tags Odoo | Tags que se aplican al ticket (opcional, desde el lápiz) |

**Tickets urgentes** (botón arriba a la derecha) crea tickets para los vencimientos que están entre 6 y 17 días sin ticket.

> **Al activar un tipo por primera vez**, el sistema no crea tickets para todo lo que ya estaba vencido o próximo a vencer en ese momento — esos ítems quedan marcados internamente como "ya vistos" sin ticket real, y solo se crea ticket automático para lo que aparezca de ahí en adelante. Esto evita un alud de tickets el día que se activa un tipo.

Los tickets se crean sin técnico asignado (quedan en la cola del equipo configurado, a triagear manualmente) y sin línea de venta asociada.

### Planificación de mantenimientos (Admin → Automatización → Mantenimientos → tab **Planificación**, solo ADMIN)

Primera tab de Mantenimientos (`?tab=planificacion`; la ruta vieja `/schedules` redirige acá). Define a qué clientes se les genera mantenimiento cada mes y con qué técnico, y permite generar el ciclo. Todo en una sola pantalla, de arriba hacia abajo:

**1. Historial del año.** Una tira con los 12 meses: grupo del mes (A/B), tareas creadas y cuántas quedaron sin hacer al cierre (en rojo si hubo). El mes en curso muestra las hechas hasta ahora; los futuros aparecen atenuados. Las flechas cambian de año.

**2. Ciclo del mes.** Card con el mes en curso, su grupo y si ya se generó:
- **Sin generar:** muestra los chequeos que bloquean la generación — clientes del grupo sin técnico, tipos de tarea sin tags de Odoo (con link a la tab Tipos de tarea) o ningún cliente en el grupo — y el botón **Generar &lt;mes&gt;**. Al terminar avisa cuántas tareas se crearon.
- **Generado:** tareas, realizadas y clientes del ciclo, sin botón.

> **Cierre automático del mes anterior:** al generar un mes nuevo, todas las tareas `PENDIENTE` o `EN CURSO` del mes anterior pasan a `NO REALIZADO` con motivo "Cierre automático de fin de mes".

**3. Asignaciones por cliente.** Una banda resumen (clientes · grupo A · grupo B · sin grupo · sin técnico) con filtro por técnico y buscador, y una card por grupo: **Sin grupo** (arriba, solo si hay; no generan tareas), **Grupo A · meses pares** (Feb · Abr · Jun · Ago · Oct · Dic) y **Grupo B · meses impares** (Ene · Mar · May · Jul · Sep · Nov). Cada fila tiene:
- el selector de grupo (A · Par / B · Impar / —): al cambiarlo, el cliente pasa a la card de su nuevo grupo;
- los meses activos marcados;
- el técnico asignado (resaltado en amarillo si el cliente tiene grupo pero no técnico).

Los cambios se guardan al instante ("Cambios guardados" arriba a la derecha) y se reflejan en la card del ciclo sin recargar. Si el guardado falla, la fila vuelve a su valor anterior.

**Rotación** (botón del header, muestra si está activa): abre el popup para activar la rotación automática de técnicos. Cuando está activa, cada generación (o cada dos, según la frecuencia) redistribuye los clientes en round-robin equilibrado entre los técnicos; el popup muestra la distribución propuesta antes de guardar.

> El **TL** no entra a Admin: genera el ciclo desde el banner de `/tasks` (ver Vista de Tareas). Las asignaciones y la rotación son solo ADMIN.

---

### Configuración de Backups (Admin → Por cliente → **Backups**, solo ADMIN)

Define qué backups monitorea `/monitoreo` para cada cliente. Hay dos tipos de backup, y un mismo cliente puede tener los dos (son ambientes distintos):

| Tipo | Qué se configura por cliente | Credenciales |
|---|---|---|
| **Veeam** | Host y puerto de cada servidor Veeam del cliente (puede tener varios) | Globales, en Admin → Integraciones → Veeam |
| **JetBackup** | Uno o más *jobs* del WHM de ONDRA | Globales, en Admin → Integraciones → JetBackup |

Las configuraciones se ven en una card por proveedor (Veeam, JetBackup, Acronis), con cuántas están habilitadas. Una fila de Veeam representa un servidor del cliente (host:puerto; un cliente con dos servidores aparece en dos filas); una de JetBackup representa un job (si un cliente tiene tres jobs, aparece en tres filas); una de Acronis, un plan con su tenant. Arriba hay un resumen por proveedor y un buscador por cliente, host, job o plan. El toggle de cada fila habilita o deshabilita la configuración al instante, sin abrir el popup.

#### Agregar una configuración

1. Presionar **Agregar cliente** y elegir el **Tipo de backup**.
2. Elegir el **Cliente**.
3. Según el tipo:
   - **Veeam:** completar host y puerto. Al elegir el cliente, el host se sugiere desde InfraDoc.
   - **JetBackup:** el sistema consulta al WHM y lista los jobs disponibles. Se pueden elegir varios a la vez. Los jobs que ya están asignados a algún cliente aparecen deshabilitados con la leyenda *"ya configurado (cliente)"*, así no se asignan dos veces.
4. Dejar **Habilitado** tildado y presionar **Guardar**.

> Si JetBackup todavía no está configurado en Integraciones, el selector de jobs muestra el aviso correspondiente. El job "JetBackup Config" (copia de la configuración del propio JetBackup) no aparece porque no respalda datos de clientes.

#### Editar y eliminar

- **Editar:** el tipo y el cliente no se pueden cambiar. En Veeam se editan host, puerto y habilitado; en JetBackup solo se puede habilitar o deshabilitar el job.
- **Probar conexión:** solo en filas de Veeam. Para JetBackup se prueba la conexión una sola vez, desde Integraciones.
- **Eliminar:** quita la configuración; no borra nada en Veeam ni en JetBackup.

#### Cómo se calcula el semáforo de JetBackup

Para cada job se toma la última ejecución registrada en JetBackup:

| Situación | Resultado en `/monitoreo` |
|---|---|
| Terminó correctamente | Success |
| Terminó con cualquier otro estado | Failed (se muestra el mensaje de JetBackup) |
| El job está corriendo ahora | En ejecución |
| Última ejecución hace más de 48 horas, o ninguna ejecución registrada | Desactualizado |
| Nunca se ejecutó | Sin resultado |
| El job ya no existe en el WHM | Failed, con la leyenda "El job ya no existe en JetBackup" |

> Por ahora JetBackup no distingue "Warning": cualquier ejecución que no termine bien se muestra como Failed. Esto se ajustará cuando haya un ejemplo real de ejecución parcial.

Un cliente con varios orígenes (uno o más servidores Veeam, JetBackup, Acronis) muestra los jobs agrupados por origen en el mismo detalle y su estado general es el peor de todos. Si alguno no responde, el cliente figura como desconectado, pero se siguen viendo (y alertando) los jobs de los que sí respondieron. Todos los días a las 7:00 se guarda además un snapshot del estado de cada cliente.

---

### Sincronización InfraDoc

La sincronización es automática y no requiere intervención: cada 4 horas InfraOps actualiza el listado de clientes desde InfraDoc y, 10 minutos después, los empareja por CUIT con los partners de Odoo.

Si se acaba de agregar un cliente en InfraDoc y hace falta que aparezca en InfraOps de inmediato, se puede forzar desde **Admin → Integraciones → InfraDoc → Sincronizar ahora**. Corre ambos pasos y muestra un resumen (clientes creados, actualizados y archivados, y cuántos quedaron emparejados con Odoo).

---

### Integraciones externas

Accesible solo para **ADMIN**. Permite configurar las credenciales y endpoints de los sistemas externos (Odoo, InfraDoc, VMware, Veeam y JetBackup) sin tocar el servidor. Los cambios toman efecto de inmediato.

Los sistemas se muestran como paneles colapsables en dos columnas. Cerrado, cada panel muestra el nombre, una descripción y el **badge de estado** (Conectado · Error · Sin probar — se actualiza al presionar "Probar conexión"). Hacer click en el panel lo abre para ver y editar los campos; solo puede haber un panel abierto a la vez (abrir otro cierra el anterior).

Dentro del panel abierto:
- **Botón "Probar conexión":** verifica las credenciales actuales contra el sistema externo
- **Botón "Guardar":** persiste la configuración en la base de datos (cifrada)
- **Última actualización:** fecha, hora y usuario que realizó el último cambio

#### Odoo

| Campo | Descripción |
|---|---|
| URL | URL base de la instancia Odoo, con protocolo (ej: `https://ondra.odoo.com`) |
| Base de datos | Nombre exacto de la DB Odoo (sensible a mayúsculas) |
| Usuario | Email del usuario bot que crea tickets y timesheets |
| API Key | Clave generada en Odoo → Config → Técnico → API Keys. Dejar vacío para no modificar |
| ID Ticketera Mantenimientos | ID del equipo en Odoo donde se crean los tickets. Visible en la URL al abrir el equipo |
| Columna "En progreso" | Nombre exacto de la columna del kanban Odoo para tickets en ejecución |
| Columna "No realizado" | Nombre exacto de la columna para tareas no concretadas |
| Columna "Hecho" | Nombre exacto de la columna donde se cierran los tickets resueltos |

#### InfraDoc

| Campo | Descripción |
|---|---|
| URL | Endpoint de la API de InfraDoc, incluir puerto si corresponde |
| API Key | Token de autenticación para la API de InfraDoc. Dejar vacío para no modificar |

#### VMware ESXi

| Campo | Descripción |
|---|---|
| Usuario | Usuario de solo lectura en los hosts ESXi (debe existir en todos los hosts monitoreados) |
| Contraseña | Contraseña del usuario de lectura. Dejar vacío para no modificar |

#### Veeam Backup & Replication

| Campo | Descripción |
|---|---|
| Usuario | Usuario de Windows agregado en Veeam B&R con rol Veeam Backup Viewer (solo lectura). Debe existir en todos los servidores Veeam monitoreados |
| Contraseña | Contraseña del usuario Veeam. Dejar vacío para no modificar |

El host y el puerto de cada servidor se cargan por cliente en Admin → Backups.

#### JetBackup

| Campo | Descripción |
|---|---|
| URL del WHM | Dirección del WHM de ONDRA con el puerto (ej: `https://servidor.ondra.com.ar:2087`). No incluir la ruta de la API |
| Usuario | Usuario dueño del token en WHM. Por defecto `root` |
| API token | Token generado en WHM → Manage API Tokens. Dejar vacío para no modificar |

"Probar conexión" consulta la lista de jobs al WHM, así que verifica URL, usuario y token a la vez. Los jobs a monitorear se asignan a cada cliente en Admin → Backups.

> Los campos de API Key y contraseñas se muestran enmascarados (`••••••••`). Usar el ícono del ojo para revelarlos temporalmente. Al guardar con el campo vacío, la credencial guardada no se modifica.

---

## Clientes

Accesible para todos los roles.

### Lista de clientes

Vista de todos los clientes activos sincronizados desde InfraDoc. Incluye una barra de búsqueda por nombre y dos KPI cards junto al buscador:

- **Horas del mes:** anillo de progreso con el total de horas contratadas, usadas y disponibles de toda la cartera (respeta el filtro de búsqueda por nombre).
- **Clientes por consumo:** conteo de clientes agrupados por zona de consumo. Cada tile es clickeable y filtra la tabla a esa zona; hacer clic de nuevo sobre la misma tile quita el filtro.

La tabla muestra dos columnas:

| Columna | Descripción |
|---|---|
| **Cliente** | Nombre del cliente. Hacer clic navega al detalle. |
| **Horas del mes** | Horas del contrato de soporte Odoo para el mes en curso: contratadas · usadas · disponibles, con barra de progreso. |

**Semáforo de horas (% usado sobre contratado):**
- **Rojo — 0%:** sin actividad, todavía no se usó ninguna hora contratada.
- **Celeste — 1% a 59%:** uso bajo.
- **Verde — 60% a 100%:** uso normal.
- **Amarillo — más de 100%:** excedente, superó las horas contratadas.

Los clientes sin contrato de horas en Odoo muestran `—` en esa columna y quedan excluidos tanto de las KPI cards como del filtro por zona. Los datos se cargan al abrir la vista; mientras se obtienen aparece un skeleton loader.

### Detalle de cliente

Al hacer clic en un cliente se ve:
- **Datos generales** del cliente
- **Infraestructura** (servidores, routers, QNAP, etc.) obtenida en tiempo real de InfraDoc
- **Historial de mantenimientos:** todas las tareas ejecutadas para ese cliente con sus logs

---

## Mi perfil

Accesible para todos los usuarios desde el menú de navegación.

### Foto de perfil

Muestra el avatar actual del usuario (o las iniciales si no hay foto). Para cambiar la foto:

1. Presionar **"Cambiar foto"**
2. Seleccionar un archivo JPG, PNG o WEBP de hasta 2 MB
3. La foto se sube automáticamente y aparece de inmediato en la card de usuario del panel lateral y en las tablas donde aparece el técnico

### Cuenta InfraOps

Muestra el email y el rol del usuario logueado en el sistema.

---

## Documentación

Accesible para todos los usuarios desde el menú de navegación (ruta `/docs`).

Ayuda contextual integrada en la propia aplicación. El contenido se filtra según el rol del usuario: cada sección es visible solo para los roles que la necesitan.

**Secciones disponibles:**

| Sección | Roles que la ven |
|---|---|
| ¿Qué es InfraOps? | Todos |
| Primer acceso | Todos |
| Vista de tareas | Todos |
| Ejecutar mantenimiento | Todos |
| Estados de tarea | Todos |
| Asignación de técnicos | TL, ADMIN |
| Coordinación de visitas | TL, ADMIN, COORDINATOR |
| Gestión de usuarios | ADMIN |

La navegación es por sidebar a la izquierda. Hacer clic en una sección carga el contenido a la derecha.

---

## Preguntas frecuentes

**¿Puedo ver tareas de otro técnico?**
Sí. En la vista de Tareas, todos los roles pueden ver el ciclo completo. Los técnicos arrancan con el filtro aplicado a sus propias tareas, pero pueden quitarlo para ver todas.

**¿Qué significa "Escalado"?**
Una tarea escalada es aquella que el técnico no pudo resolver y fue derivada a un técnico senior. El ticket original en Odoo se reasigna; no se crea uno nuevo.

**¿Cada cuánto se actualiza el inventario de InfraDoc?**
Automáticamente cada 4 horas. Los administradores pueden forzar una sincronización manual desde Panel Admin → Integraciones → InfraDoc → **Sincronizar ahora**.
