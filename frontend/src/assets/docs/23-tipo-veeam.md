# Veeam Backup

Se genera para los clientes con un servidor Veeam cargado en Admin → Backups, aunque esté deshabilitado (control manual).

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
- **Desvío por fulls:** si alguna VM (por job o Agent) tiene **menos de 2 fulls** en el mes (0 o 1), al guardar genera el
  desvío **"Alguna VM con menos de 2 fulls en el mes"**. El umbral se ajusta (y se apaga por cliente) en Reglas de desvío.
- **Mientras lee Veeam** (puede tardar): el form muestra "Leyendo Veeam y ESXi…" y Completar / Guardar progreso quedan deshabilitados.
- **Si un servidor no responde y otro sí:** el control sigue automático con los jobs del que respondió. Las VMs del caído
  quedan en **VMs fuera de jobs** con la opción **Job** habilitada (viene marcada si el mes pasado estaban en un job) y
  los fulls se cargan a mano con la botonera.
- **Si ningún servidor responde:** el form vuelve al modo manual de siempre (cobertura y fulls a mano para cada VM),
  con el aviso de revisar configuración en cada servidor.
- **Observaciones**
