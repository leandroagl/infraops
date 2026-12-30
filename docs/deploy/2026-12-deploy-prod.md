# Deploy a producción — diciembre 2026

Pasa `develop` completo a `main` (24 migraciones nuevas, NestJS 12, Angular 22, sesiones con cookie, rol de DB sin superusuario).
Se hace **con Odoo 19**; Odoo 20 va después (sección 8).

**Reglas**
- Ir en orden. Si un paso no da lo esperado: parar, no seguir.
- Nunca `docker compose down -v` (borra la base).
- En prod, trabajar como root con `sudo -i` (con `sudo` suelto se pierde el `export COMPOSE_FILE`).
- `umask 077` solo para los dumps. **Antes de `git pull` o `git checkout`, `umask 022`**: si no, los archivos quedan legibles
  solo por root, ese permiso pasa a las imágenes y pueden fallar el backend (corre como `node`) y los assets del front.
- No cambiar `INTEGRATIONS_ENCRYPT_KEY` ni `DB_PASSWORD` del `.env` raíz.
- Mejor de tarde y fuera de los crons (23:00 foto de horas del 28 al 31, 03:00 backup, 07:30 backups, 08:00 vencimientos).

---

## 1. Antes del día del deploy

- [ ] Todo lo que entra está probado en el test server.
- [ ] Avisar al equipo: corte breve; **todos tienen que volver a loguearse**, también la tele (usuario DISPLAY).
- [ ] En el server de prod, revisar el estado:

```bash
sudo -i
cd /opt/infraops            # confirmar que es esta la ruta
git status -sb              # tiene que estar en main y sin cambios locales
git rev-parse --short HEAD  # anotar: versión actual de prod
df -h                       # 15 GB libres o más para imágenes nuevas + dump
docker version --format '{{.Server.Version}}'   # 25 o más (el compose nuevo usa start_interval)
docker compose version                          # 2.24 o más (el overlay de prod usa !reset)
grep -oE '^[A-Z_]+=' .env backend/.env          # qué variables hay, sin mostrar valores
```

### Ensayo de migraciones (recomendado)

Corre las migraciones sobre una copia de los datos reales, **en el test server** (en prod no sirve: la imagen vieja no trae
las migraciones nuevas y dice `No migrations are pending`), **sin levantar la app sobre esa copia**
(si se levantara, sus crons escribirían en el Odoo real).

En prod:

```bash
export COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml
(umask 077; docker compose exec -T db pg_dump -U infraops -d infraops -Fc > ~/infraops_ensayo.dump)
```

Copiar el archivo al test server (scp) y ahí, en la carpeta de InfraOps:

```bash
docker compose exec -T db createdb -U infraops infraops_ensayo
docker compose exec -T db pg_restore -U infraops -d infraops_ensayo --no-owner < ~/infraops_ensayo.dump
docker compose exec -e POSTGRES_DB=infraops_ensayo db sh /docker-entrypoint-initdb.d/10-app-role.sh
docker compose exec -e DB_NAME=infraops_ensayo backend npm run migration:run:prod
```

- [ ] Terminó sin error. Si avisa `[DeviationRulesCatalog] ATENCIÓN`, anotar el equipo de Odoo que indica.
- [ ] Limpiar: `docker compose exec -T db dropdb -U infraops infraops_ensayo` y borrar los dos `~/infraops_ensayo.dump`.

---

## 2. Merge a main

En la PC de desarrollo:

```bash
git fetch origin
git tag pre-deploy-2026-12 714dc145        # el commit que corre prod (paso 1), no el último main
git checkout main && git pull
git merge --no-ff develop
git push origin main pre-deploy-2026-12
git checkout develop
```

## 3. Backup (en prod)

La app se frena antes del dump para no perder nada de lo último que se cargó. **Empieza el corte.**

```bash
cd /opt/infraops
export COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml   # repetir si se abre otra terminal
umask 077
mkdir -p ~/pre-deploy-2026-12
docker compose stop backend
docker compose exec -T db pg_dump -U infraops -d infraops -Fc > ~/pre-deploy-2026-12/infraops.dump
cp .env ~/pre-deploy-2026-12/env-raiz
cp backend/.env ~/pre-deploy-2026-12/env-backend
ls -lh ~/pre-deploy-2026-12
docker compose exec -T db pg_restore -l < ~/pre-deploy-2026-12/infraops.dump | grep -c 'TABLE DATA'   # mayor a 0
umask 022
```

- [ ] Copiar la carpeta **fuera del server**. Tiene secretos: guardarla en un lugar restringido.
- [ ] Opcional: snapshot de la VM en ESXi (borrarlo a los pocos días).

## 4. Código y variables

```bash
umask 022               # imprescindible antes del pull (ver Reglas)
git pull
openssl rand -hex 32    # → APP_DB_PASSWORD
openssl rand -hex 48    # → JWT_REFRESH_SECRET
```

**`.env` raíz** — agregar:

```
APP_DB_PASSWORD=<el primero>
```

**`backend/.env`** — agregar o cambiar:

```
DB_USER=infraops_app
DB_PASSWORD=<igual a APP_DB_PASSWORD>
JWT_REFRESH_SECRET=<el segundo>
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
COOKIE_SECURE=true
COOKIE_PATH=/api/auth
CORS_ORIGIN=https://infraops.ondra.com.ar
NODE_ENV=production
```

- [ ] `JWT_SECRET` tiene 32 caracteres o más y no es el de ejemplo.
- [ ] `INTEGRATIONS_ENCRYPT_KEY` sigue igual (64 hex).
- [ ] `ALLOW_TASK_RESET` **no** está.

## 5. Base: rol y migraciones, con la app apagada

```bash
docker compose build
docker compose up -d db
docker compose ps db                                            # esperar (healthy)
docker compose exec db sh /docker-entrypoint-initdb.d/10-app-role.sh
docker compose run --rm --entrypoint sh backend -c 'npm run migration:run:prod'
```

- [ ] El rol termina con "Rol infraops_app listo".
- [ ] Las migraciones terminan sin error. Cada una va en su propia transacción: si una falla, las anteriores quedan
  aplicadas → no levantar la app; corregir o ir a Rollback.

**Frenar los automáticos antes de levantar.** El Resumen SLA viene **encendido**: un día hábil después de las 9:00
mandaría chats a todos los técnicos dentro de los 15 minutos de levantar. Y si los tickets automáticos de Red estaban activos en prod, se migran sin
fecha de corte y podrían ticketear alertas viejas.

```bash
docker compose exec -T db psql -U infraops -d infraops -c "UPDATE sla_digest_settings SET enabled = false;"
docker compose exec -T db psql -U infraops -d infraops -c "UPDATE monitoring_signal_rules SET auto_ticket_since = now() WHERE auto_ticket;"
docker compose exec -T db psql -U infraops -d infraops -c "SELECT enabled FROM sla_digest_settings;"
docker compose exec -T db psql -U infraops -d infraops -c "SELECT signal_key, enabled, auto_ticket FROM monitoring_signal_rules;"
docker compose exec -T db psql -U infraops -d infraops -c "SELECT type, enabled, helpdesk_team_id FROM expiration_type_settings;"
```

- [ ] Anotar qué quedó encendido (lo que ya estaba activo en prod se conserva).

## 6. Levantar

```bash
docker compose up -d
docker compose ps                       # backend y db (healthy); db-backup healthy al rato
docker compose logs --tail=100 backend  # sin errores
ls -lh backups/db                       # primer dump automático
```

**Termina el corte.** Verificar en `https://infraops.ondra.com.ar`:

- [ ] Login y F5: sigue adentro (si vuelve al login, revisar `COOKIE_PATH` / `COOKIE_SECURE`).
- [ ] Logout y login con un usuario técnico.
- [ ] Tele: volver a loguear, el dashboard muestra datos.
- [ ] `/tasks`: están las tareas de diciembre; abrir una y ver la ficha de InfraDoc.
- [ ] Admin → Integraciones: probar conexión de Odoo e InfraDoc (confirma que las credenciales se descifran).
- [ ] `/monitoreo` carga.
- [ ] `/equipo` abre en enero 2027 (sin tareas hasta generar el ciclo) y un técnico no lo ve.
- [ ] Cerrar una tarea real que ya esté hecha: ticket cerrado y horas **una sola vez** en Odoo.
- [ ] Subir un avatar.

## 7. Configurar en prod (no viaja con el código)

- [ ] Integraciones: equipo de **Soporte** de Odoo (ahí van los tickets de desvío); PRTG (URL y token).
- [ ] Backups: un servidor Veeam por fila; los clientes con Veeam viejo sin API, con "Habilitado" destildado.
- [ ] Sites UniFi y PRTG (probe ↔ cliente).
- [ ] Mantenimientos: tipos de tarea, reglas de desvío (incluidas la de menos de 2 fulls de Veeam y la de servidor o DC que no se pudo controlar) y técnico por cliente.
- [ ] Monitoreo: señales y equipo por fuente. Tickets automáticos: activarlos de a uno.
- [ ] Resumen SLA: revisar equipos y hora, y recién ahí encenderlo. Si se enciende después de la hora configurada, sale ese mismo día.
- [ ] Al día siguiente: `docker compose logs db-backup` muestra `OK`, y revisar Auditoría → Tickets Odoo.
- [ ] Después de la primera corrida de las 8:00, revisar en Monitoreo → Vencimientos los que quedaron sin ticket.
- [ ] Certificado HTTPS: vence el **3/3/2027** y se renueva por el puerto 80, hoy cerrado. Antes de febrero: dejar el 80 abierto,
  pasar a validación por DNS, o renovarlo a mano entre el 1/2 y el 3/3.

## 8. Después: Odoo 20 y ciclo de enero

- [ ] Probar **escrituras** contra el Odoo 20 de prueba: abrir, reasignar y cerrar ticket, cargar horas, chat del Resumen SLA.
- [ ] Migrar Odoo a 20 solo con este deploy ya en prod (la versión anterior usa `read_group` y rompe el dashboard).
- [ ] Repetir en prod: probar conexión, dashboard, abrir y cerrar un ticket.
- [ ] Generar enero **al final**: también cierra lo que quedó abierto de diciembre como "No realizada" en Odoo.
  Antes, completar lo que falte de diciembre.

---

## Rollback

Vuelve código, variables **y base** al estado del paso 3. Se pierde lo cargado en InfraOps después del dump; lo ya escrito
en Odoo no se deshace. No alcanza con volver el código, ni sirve `pg_restore --clean` sobre la base migrada
(las tablas nuevas referencian a las viejas): se recrea la base.

```bash
sudo -i
cd /opt/infraops
export COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml
umask 022
docker compose stop frontend backend db-backup
docker compose exec -T db dropdb -U infraops --force infraops
docker compose exec -T db createdb -U infraops infraops
docker compose exec -T db pg_restore -U infraops -d infraops --no-owner < ~/pre-deploy-2026-12/infraops.dump
git checkout pre-deploy-2026-12
cp ~/pre-deploy-2026-12/env-raiz .env
cp ~/pre-deploy-2026-12/env-backend backend/.env
docker compose up -d --build --remove-orphans
docker compose ps
```

Antes del `dropdb`: verificar que `~/pre-deploy-2026-12/infraops.dump` existe y no está vacío. Para volver a
intentar el deploy: `git checkout main` y retomar desde el paso 3.
