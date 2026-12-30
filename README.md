# InfraOps

Sistema de orquestación de trabajo interno de ONDRA. Reemplaza planillas Excel para coordinar tareas técnicas recurrentes: mantenimientos de servidores, visitas a clientes, controles de UPS y antivirus, inventario de parque.

## Stack

- **Backend:** NestJS · TypeORM · PostgreSQL
- **Frontend:** Angular 22 · Angular Material 22 (tema M2) · Node 24 LTS
- **Infraestructura:** Docker Compose · nginx

## Entornos y ramas

| Entorno | Rama | Acceso | SSL |
|---|---|---|---|
| Local (desarrollo) | `feature/*` | `localhost:4200` / `localhost:3000` | No |
| Test | `develop` | IP del servidor, puerto 80 | No |
| Producción | `main` | Dominio público, puerto 443 | Let's Encrypt |

**Ciclo de vida:**
```
feature/* → develop (test server) → main (producción)
```

Cada release a producción se tagea: `git tag v1.x && git push origin v1.x`

---

## Requisitos del servidor (test y producción)

```bash
# Ubuntu 22.04+ — instalar desde el repo oficial de Docker (no usar docker.io)
sudo apt update
sudo apt install -y ca-certificates curl gnupg git
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg
echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

sudo usermod -aG docker $USER
# Cerrar sesión y volver a entrar (o ejecutar newgrp docker) para que aplique el grupo
```

---

## Configuración inicial (ambos entornos)

```bash
git clone <repo-url> infraops
cd infraops

# Variables de entorno para docker-compose
cp .env.example .env
nano .env   # setear DB_PASSWORD, APP_DB_PASSWORD (y DOMAIN solo en producción)

# Variables del backend
cp backend/.env.example backend/.env
nano backend/.env   # DB_PASSWORD = APP_DB_PASSWORD del .env raíz, JWT_SECRET y resto
```

### Variables requeridas

**`.env` (raíz):**

| Variable | Descripción | Ejemplo |
|---|---|---|
| `DB_PASSWORD` | Password del superusuario `infraops` (solo administración, el backend no lo usa) | cadena aleatoria larga |
| `APP_DB_PASSWORD` | Password del rol `infraops_app` con el que conecta el backend (sin superusuario) | otra cadena aleatoria larga |
| `SERVER_IP` | Solo producción: IP interna del servidor | `192.168.1.50` |

**`backend/.env`:**

| Variable | Descripción |
|---|---|
| `DB_HOST` | Nombre del servicio DB en compose (`db`) |
| `DB_PORT` | Puerto PostgreSQL (`5432`) |
| `DB_NAME` | Nombre de la base (`infraops`) |
| `DB_USER` | Rol PostgreSQL de la app (`infraops_app`, sin superusuario) |
| `DB_PASSWORD` | Igual a `APP_DB_PASSWORD` del `.env` raíz |
| `JWT_SECRET` | Secreto del access token. Mínimo 32 caracteres; el backend **no arranca** si es corto o el valor de ejemplo |
| `JWT_REFRESH_SECRET` | Secreto del refresh token. Mismas reglas y **distinto** de `JWT_SECRET`. Generar: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_ACCESS_EXPIRES_IN` | *Opcional.* Duración del access token (default `15m`). Vive en memoria del front y se renueva solo |
| `JWT_REFRESH_EXPIRES_IN` | *Opcional.* Duración del refresh token (default `7d`; rota cuando le quedan < 24 h). La tele (DISPLAY) no vence |
| `COOKIE_SECURE` | `true` en prod (HTTPS): la cookie del refresh solo viaja por HTTPS. Con `NODE_ENV=production` el backend **no arranca** si no es `true` |
| `COOKIE_PATH` | Path de la cookie del refresh. Prod: `/api/auth` (nginx sirve la API bajo `/api`). Dev: `/auth` (default) |
| `CORS_ORIGIN` | *Opcional.* Origen permitido del front (default `http://localhost:4200`). En prod: la URL pública |
| `THROTTLE_GLOBAL_LIMIT` | *Opcional.* Requests por IP cada 15 min (default `1000`). Login: 10 cada 10 min, fijo |
| `PORT` | Puerto del backend (`3000`) |
| `INTEGRATIONS_ENCRYPT_KEY` | Clave AES-256 de las credenciales de integraciones: 64 caracteres hex. El backend **no arranca** sin una válida. Generar: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Va en el backup de la VM junto con la base: perderla obliga a recargar todas las credenciales |
| `INFRADOC_URL` | *Opcional.* Solo valor inicial: se usa hasta que se guarde la config en **Admin → Integraciones → InfraDoc** |
| `INFRADOC_API_KEY` | *Opcional.* Ídem. La URL y la API key se administran desde la UI (la key se guarda cifrada); cambiarlas **no** requiere tocar el `.env` ni redeployar |

---

## Test Server

### Setup inicial

```bash
git checkout develop
docker compose up --build -d
```

La primera vez tarda más (compila Angular + TypeScript + corre migraciones).

Verificar que está corriendo:

```bash
docker compose ps
curl http://localhost       # debe devolver HTML del frontend
curl http://localhost/api/  # debe responder (401 o similar, no 502)
```

La app queda disponible en `http://<IP-del-servidor>`.

### Crear usuario admin inicial

Solo la primera vez, una vez que el backend está corriendo:

```bash
docker compose exec backend node dist/scripts/seed-admin.js
```

Imprime el email y la contraseña generada. **Guardar la contraseña — no se vuelve a mostrar.**
El usuario tiene `mustChangePassword: true`, así que pedirá cambiarla al primer login.

### Scripts de base de datos

#### Botones de prueba del ciclo (solo desarrollo local)

En Admin → Mantenimientos → Planificación, **Limpiar ciclo** borra las tareas de mantenimiento del mes en curso y del
anterior; **Simular cambio de mes** pasa las del mes en curso al anterior: la próxima generación las cierra. No tocan Odoo ni los
vencimientos. Aparecen solo con el build de desarrollo del front y `NODE_ENV=development` + `ALLOW_TASK_RESET=true` en
el backend; si falta algo, `/schedules/dev/*` responde 404.

#### Limpiar tareas de un mes (reset-month)

Útil para deshacer una generación mensual en el servidor de pruebas.
Requiere `ALLOW_TASK_RESET=true` en `backend/.env` — **nunca habilitar en producción.**

```bash
# Dry-run: muestra cuántas tareas se borrarían (no borra nada)
docker compose exec backend node dist/scripts/reset-month.js --year=2026 --month=08

# Aplicar el borrado
docker compose exec backend node dist/scripts/reset-month.js --year=2026 --month=08 --confirm
```

> **Nota local (desarrollo):** `npm run db:reset-month` no pasa argumentos correctamente en PowerShell.
> Usar ts-node directamente desde `backend/`:
> ```powershell
> npx ts-node -r tsconfig-paths/register src/scripts/reset-month.ts --year=2026 --month=08 --confirm
> ```

### Actualizar

```bash
git pull
docker compose up --build -d
```

Las migraciones de base de datos corren automáticamente al reiniciar el backend.

### Pasar el backend al rol sin superusuario (una sola vez por servidor)

Las bases creadas antes de `db/init/10-app-role.sh` tienen todo a nombre del superusuario `infraops`, y el
backend conectaba con él (una SQL injection podría ejecutar comandos en el contenedor con `COPY … PROGRAM`).
En una instalación nueva el rol se crea solo; en un servidor existente (test y producción):

```bash
# 1. .env raíz: agregar APP_DB_PASSWORD=<cadena aleatoria larga>
# 2. Recrear la db para que tome la variable y el script montado
docker compose up -d db            # prod: con -f docker-compose.yml -f docker-compose.prod.yml
# 3. Crear el rol y pasarle la base (idempotente; repetirlo también rota la contraseña)
docker compose exec db sh /docker-entrypoint-initdb.d/10-app-role.sh
# 4. backend/.env: DB_USER=infraops_app y DB_PASSWORD=<el mismo APP_DB_PASSWORD>
docker compose up -d backend
docker compose ps                  # backend tiene que quedar (healthy)
```

Vuelta atrás: `DB_USER=infraops` + la password del superusuario en `backend/.env` y `docker compose up -d backend`
(el superusuario sigue pudiendo todo).

### Backup de la base (nocturno)

El servicio `db-backup` hace un `pg_dump` (formato custom) **todos los días a las 03:00** y uno al arrancar si no hay
ninguno de las últimas 24 h. Los deja en **`./backups/db/`** del host (`infraops_AAAA-MM-DD_HHMM.dump`, permisos 600) y
borra los de **más de 14 días** (`BACKUP_HOUR` / `BACKUP_KEEP_DAYS` en `docker-compose.yml`). Esa carpeta entra en el
backup de la VM: así hay copia fuera del servidor.

- `docker compose ps` muestra `db-backup` como **healthy** si hay un dump de las últimas 26 h.
- `docker compose logs db-backup` → una línea `OK …` por backup (o `ERROR pg_dump falló`).
- No crear `./backups/db` a mano con otro dueño: el contenedor corre como root **sin capabilities** y solo puede escribir
  si la carpeta es de root (Docker la crea así).
- Los dumps tienen las credenciales de integraciones **cifradas**: para usarlos en otro servidor hace falta la misma
  `INTEGRATIONS_ENCRYPT_KEY`.

**Restaurar** (pisa la base actual; frenar el backend antes):

```bash
docker compose stop backend
docker compose exec db-backup sh -c 'ls /backups'          # elegir el dump
docker compose exec db-backup sh -c 'pg_restore -h db -U infraops -d infraops --clean --if-exists /backups/infraops_AAAA-MM-DD_HHMM.dump'
docker compose start backend
```

Para revisar un dump sin tocar la base real, restaurarlo en una base aparte (`createdb … restoretest` y `-d restoretest --no-owner`).

---

## Producción

El dominio de producción es `infraops.ondra.com.ar`. HTTPS con certificado Let's Encrypt (renovación automática).

**Prerrequisito:** el dominio debe apuntar a la IP pública del servidor y los puertos 80 y 443 deben estar abiertos en el firewall/router.

---

### Primer deploy — obtener el certificado SSL

Let's Encrypt requiere que el servidor responda en el puerto 80 para validar el dominio. El proceso es en dos pasos para evitar el problema del huevo y la gallina (nginx no puede arrancar con SSL si el cert no existe todavía).

```bash
git checkout main

# Configurar .env
cp .env.example .env
nano .env
# Setear:
#   DB_PASSWORD=<contraseña segura>
#   DOMAIN=infraops.ondra.com.ar

# Configurar backend/.env
cp backend/.env.example backend/.env
nano backend/.env   # setear DB_PASSWORD, JWT_SECRET y demás

# Paso 1: levantar el stack en HTTP (sin prod overlay)
# nginx sirve /.well-known/acme-challenge/ para que certbot pueda validar
docker compose up --build -d

# Paso 2: obtener el cert con certbot (webroot, sin detener nginx)
docker compose run --rm certbot certonly \
  --webroot -w /var/www/certbot \
  -d infraops.ondra.com.ar \
  --email admin@ondra.com.ar \
  --agree-tos --no-eff-email

# Paso 3: reiniciar con el stack completo (HTTPS + renovación automática)
docker compose down
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

Verificar:

```bash
curl https://infraops.ondra.com.ar       # HTML del frontend
curl https://infraops.ondra.com.ar/api/  # respuesta del backend (401 o similar)
```

---

### Renovación automática

El servicio `certbot` del compose corre en loop y renueva el cert automáticamente cuando quedan menos de 30 días. Pero nginx necesita un restart para cargar el cert renovado.

Agregar al crontab del servidor:

```bash
# Ejecutar en el servidor (abre el editor de crontab)
crontab -e

# Agregar esta línea — reinicia nginx los domingos a las 3am
0 3 * * 0 cd /opt/infraops && docker compose -f docker-compose.yml -f docker-compose.prod.yml restart frontend
```

---

### Actualizar

```bash
git pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

Antes de actualizar producción, siempre validar primero en el test server.

### Rollback

```bash
# Ver versiones disponibles
git tag

# Volver a una versión anterior
git checkout v1.1
docker compose -f docker-compose.yml -f docker-compose.prod.yml up --build -d
```

Si la versión anterior tenía migraciones de base de datos diferentes:

```bash
docker compose exec backend npm run migration:revert
```

Ejecutar una vez por cada migración a revertir.

---

## Nginx — Configuración

### Test server (HTTP)

La configuración está en `frontend/nginx.conf` y se incluye en la imagen al buildear. No requiere intervención en el servidor.

Comportamiento:
- `/` → sirve `index.html` de Angular (con SPA fallback para rutas del router)
- `/assets/*`, `*.js`, `*.css` → archivos estáticos con cache largo
- `/api/*` → proxy hacia `http://backend:3000/` (el prefijo `/api` se stripea)

### Producción (HTTPS)

La configuración en `frontend/nginx-prod.conf.template` se monta sobre la imagen vía volume override en `docker-compose.prod.yml`. El contenedor aplica `envsubst` automáticamente reemplazando `${DOMAIN}`.

Comportamiento adicional:
- Puerto 80 sirve el ACME challenge de certbot y redirige todo lo demás a HTTPS
- Puerto 443 con TLS 1.2/1.3
- Certs desde `/etc/letsencrypt/live/${DOMAIN}/` (volumen compartido con el servicio certbot)

Para modificar la configuración de nginx en producción:

```bash
# Editar el template
nano frontend/nginx-prod.conf.template

# Reiniciar nginx (sin rebuild de imagen)
docker compose -f docker-compose.yml -f docker-compose.prod.yml restart frontend
```

---

## Logs y troubleshooting

```bash
# Ver logs de todos los servicios
docker compose logs -f

# Ver logs de un servicio específico
docker compose logs -f backend
docker compose logs -f frontend

# Estado de los contenedores
docker compose ps

# Entrar al contenedor del backend
docker compose exec backend sh

# Ver logs de nginx (accesos)
docker compose exec frontend cat /var/log/nginx/access.log

# Correr migraciones manualmente
docker compose exec backend npm run migration:run:prod

# Ver migraciones aplicadas
docker compose exec backend npm run migration:show
```

### El backend no levanta

1. Verificar logs: `docker compose logs backend`
2. Verificar que `backend/.env` existe y tiene todas las variables
3. Verificar que la DB está up y sana: `docker compose ps db` (el backend espera a que esté `healthy`)
4. Verificar conexión: `docker compose exec backend sh -c "nc -zv db 5432"`
5. `password authentication failed for user "infraops_app"`: falta correr el paso del rol sin superusuario
   (arriba) o `DB_PASSWORD` del backend no coincide con `APP_DB_PASSWORD`

Los contenedores corren sin capabilities (`cap_drop: ALL` + solo las que cada imagen necesita para arrancar) y con
`no-new-privileges`. El backend tiene healthcheck en `GET /health` (la base responde); el frontend arranca recién
cuando el backend está `healthy`. En producción la red `backend_net` (backend ↔ db) es interna: la db no tiene
salida a internet y el frontend no la ve.

### nginx devuelve 502 Bad Gateway en `/api/`

El backend no está respondiendo. Verificar:

```bash
docker compose ps backend
docker compose logs backend
```

### Certificado SSL vencido

El cert del servidor dura 2 años. Al renovar (pasos 2 y 4 del setup), copiar los nuevos archivos al servidor y reiniciar nginx:

```bash
# Copiar los nuevos certs al servidor
scp infraops-server.crt infraops-server.key usuario@192.168.1.x:~/infraops/certs/

# Reiniciar nginx para cargar el nuevo cert (sin rebuild)
docker compose -f docker-compose.yml -f docker-compose.prod.yml restart frontend
```

---

## Pendiente (fuera de scope v1)

- Backups automáticos de la base de datos
- Monitoreo del servidor (uptime, alertas)
- CI/CD automatizado (GitHub Actions)
