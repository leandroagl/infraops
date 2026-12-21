#!/bin/sh
# Backup nocturno de la base: pg_dump (formato custom) a /backups, montado desde ./backups/db del host.
# Corre uno al arrancar si no hay ninguno de las últimas 24 h, y después todos los días a BACKUP_HOUR.
# Borra los de más de BACKUP_KEEP_DAYS días. Restaurar: ver README → "Backup de la base".
set -eu

DIR=/backups
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
HOUR="${BACKUP_HOUR:-03}"
# Los dumps tienen hashes de contraseñas y credenciales cifradas: solo los lee el dueño.
umask 077

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }

run_backup() {
  ts="$(date +%Y-%m-%d_%H%M)"
  tmp="$DIR/.infraops_$ts.dump.partial"
  if pg_dump -h db -U "$PGUSER" -d "$PGDATABASE" -Fc -f "$tmp"; then
    mv "$tmp" "$DIR/infraops_$ts.dump"
    log "OK infraops_$ts.dump ($(du -h "$DIR/infraops_$ts.dump" | cut -f1))"
    # -mtime +N = más de N*24 h: con KEEP_DAYS-1 quedan los últimos KEEP_DAYS días.
    find "$DIR" -maxdepth 1 -name 'infraops_*.dump' -mtime +"$((KEEP_DAYS - 1))" -print -delete \
      | while read -r f; do log "borrado $f"; done
  else
    rm -f "$tmp"
    log "ERROR pg_dump falló"
  fi
}

recent_backup() {
  [ -n "$(find "$DIR" -maxdepth 1 -name 'infraops_*.dump' -mmin -1440 2>/dev/null | head -n 1)" ]
}

log "Backups en $DIR a las $HOUR:00, se conservan $KEEP_DAYS días"
recent_backup || run_backup

last_day=""
# Si arrancó dentro de la hora del backup, el de recién cuenta como el de hoy.
[ "$(date +%H)" = "$HOUR" ] && recent_backup && last_day="$(date +%F)"
while :; do
  if [ "$(date +%H)" = "$HOUR" ] && [ "$(date +%F)" != "$last_day" ]; then
    run_backup
    last_day="$(date +%F)"
  fi
  sleep 60
done
