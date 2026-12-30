# Dominio Windows

Control mensual de los servidores Windows y controladores de dominio (DC) del cliente. La lista sale de InfraDoc.

## Qué se carga por equipo

- **Updates:** Al día, Pendientes o Error.
- **Script de reinicio:** Ejecutándose, Sin tarea o Error de ejecución.
- **Solo en los DC:** el JSON que devuelve `Get-DCHealthSnapshot.ps1`. Muestra replicación, DNS y SYSVOL. Si el JSON es de otro equipo, la card avisa.

Todos los equipos arrancan en **Sin controlar**: hay que cargar cada uno.

## Si no se pudo controlar un equipo

Marcar **No se pudo controlar** y escribir el motivo (apagado, sin acceso, el script falla). El motivo es obligatorio y queda en el registro. Si la regla está activa en Admin → Mantenimientos → Reglas de desvío, además sugiere un ticket.

## Guardar y completar

- **Guardar progreso** se puede siempre, aunque falten equipos. Un JSON inválido no se guarda, y se avisa.
- **Completar mantenimiento** pide que todos los equipos estén controlados o tengan motivo. Si falta alguno, el aviso dice cuáles.
