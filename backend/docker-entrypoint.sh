#!/bin/sh
set -e

# El volumen de avatares puede venir de cuando el contenedor corría como root: se le pasa a "node"
# y desde acá en adelante todo corre sin privilegios.
if [ "$(id -u)" = "0" ]; then
  chown -R node:node /app/uploads
  exec su-exec node "$0" "$@"
fi

echo "Corriendo migraciones..."
npm run migration:run:prod

echo "Iniciando aplicación..."
exec node dist/main
