# Equipo

Ficha mensual de cada técnico, para la devolución. La ven ADMIN, TL y Coordinación.

Arriba se elige el mes y a la izquierda el técnico. Figura quien tenga tareas asignadas ese mes, sin importar su rol. Empieza en enero de 2027: antes no se registraba lo que faltaba al empezar.

No hay nota ni porcentajes: cada pregunta se responde con su dato y abajo está la evidencia, tarea por tarea.

## Qué responde

| Pregunta | De dónde sale |
|---|---|
| **¿Había para documentar?** | Datos que faltaban en InfraDoc al abrir la tarea, o que aparecieron durante el control |
| **¿Se documentó?** | "Sí" en una tarea = no quedó ningún dato pendiente al cerrarla |
| **¿Cerró sus tareas?** | Tareas cerradas sobre el total del mes. Las no realizadas y las abiertas se aclaran al lado. Los vencimientos abiertos de meses anteriores no cuentan |
| **¿Quedó algo sin controlar?** | Servidores, DC y BMC marcados como "No se pudo controlar" |

La documentación se mide en los tipos de tarea con ficha de InfraDoc: servidores, routers y redes, NAS, UPS y Veeam.

## Cómo se cuenta

- **La tarea cuenta para el técnico asignado al cerrarla.** Quien cierra un control que tenía otra persona tiene que asignárselo antes. Una tarea cerrada no se puede reasignar.
- **Lo que faltaba al empezar** se registra la primera vez que alguien abre la tarea. Mientras siga abierta solo puede subir, por ejemplo si el control detecta una VM que no está en InfraDoc.
- **Lo que quedó pendiente** se lee de InfraDoc al completar la tarea. Lo que se documente después de cerrar no cambia la ficha.
- InfraDoc no informa quién completó cada dato: se le atribuye al técnico de la tarea.

## Aclaraciones que pueden aparecer

- **Sin dato de inicio:** al cerrar no quedaba nada pendiente, pero no se registró qué faltaba al empezar. No se afirma que había ni que no había.
- **Sin verificar:** la tarea se cerró sin poder leer la ficha (InfraDoc o Veeam no respondían). No cuenta en contra.
- **Sin motivo cargado:** el técnico no explicó por qué quedó pendiente. El motivo es opcional al cerrar.

**Contexto del mes** muestra los tickets abiertos por hallazgos de los controles. Es solo informativo: detectar problemas no resta.
