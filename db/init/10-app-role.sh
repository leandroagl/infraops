#!/bin/sh
# Rol de la aplicación sin superusuario (el backend conecta con él, no con POSTGRES_USER).
#
# - Instalación nueva: lo corre solo el entrypoint de postgres (montado en /docker-entrypoint-initdb.d).
# - Base existente: correrlo una vez a mano (idempotente, se puede repetir; también rota la contraseña):
#     docker compose exec db sh /docker-entrypoint-initdb.d/10-app-role.sh
#
# Deja al rol como dueño de la base, del schema public y de todo lo que hay en él, para que
# las migraciones de TypeORM sigan pudiendo crear y alterar tablas.
set -eu

: "${APP_DB_PASSWORD:?Falta APP_DB_PASSWORD}"
APP_ROLE="${APP_DB_USER:-infraops_app}"

psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -v app="$APP_ROLE" -v pw="$APP_DB_PASSWORD" -v db="$POSTGRES_DB" <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'app')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app') \gexec

ALTER ROLE :"app" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'pw';
ALTER DATABASE :"db" OWNER TO :"app";
ALTER SCHEMA public OWNER TO :"app";

-- Tablas/vistas primero (arrastran índices y secuencias propias), después secuencias sueltas y tipos (enums).
SELECT format('ALTER TABLE public.%I OWNER TO %I', c.relname, :'app')
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
  AND c.relowner <> (SELECT oid FROM pg_roles WHERE rolname = :'app') \gexec

SELECT format('ALTER SEQUENCE public.%I OWNER TO %I', c.relname, :'app')
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'S'
  AND c.relowner <> (SELECT oid FROM pg_roles WHERE rolname = :'app') \gexec

SELECT format('ALTER TYPE public.%I OWNER TO %I', t.typname, :'app')
FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public' AND t.typtype = 'e'
  AND t.typowner <> (SELECT oid FROM pg_roles WHERE rolname = :'app') \gexec
SQL

echo "Rol $APP_ROLE listo (sin superusuario, dueño de $POSTGRES_DB)."
