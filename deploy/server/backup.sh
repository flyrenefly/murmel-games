#!/usr/bin/env bash
# Tägliche Datenbanksicherung (murmel-backup.timer): pg_dump nach /var/backups/murmel, 14 Tage.
# Scheitert sie oder die Kopie außer Haus, bekommen die Admins eine Mail (server/src/sicherung-mail.ts).
set -euo pipefail
ROOT="${MURMEL_ROOT:-/opt/murmel}"
DIR="${MURMEL_BACKUP_DIR:-/var/backups/murmel}"
dc() { docker compose -f "$ROOT/compose.yml" --project-directory "$ROOT" "$@"; }

if [ "${1:-}" != --lauf ]; then
  log=$(mktemp)
  trap 'rm -f "$log"' EXIT
  rc=0
  "$0" --lauf 2>&1 | tee "$log" || rc=$?
  [ "$rc" = 0 ] && exit 0
  # eigener Container ohne Datenbank: die Mail geht auch raus, wenn gerade die Datenbank das Problem ist
  tail -n 20 "$log" | dc run --rm -T --no-deps sicherung-mail || echo "[mail] nicht verschickt" >&2
  exit "$rc" # systemd zeigt den Fehler weiterhin
fi

mkdir -p "$DIR"
f="$DIR/murmel-$(date +%F-%H%M).sql.gz"
dc exec -T db pg_dump -U murmel -d murmel --no-owner | gzip -9 > "$f.tmp"
# eine leere oder kaputte Sicherung nicht behalten
gzip -t "$f.tmp" && [ "$(zcat "$f.tmp" | head -c 100 | wc -c)" -gt 0 ]
mv "$f.tmp" "$f"
find "$DIR" -maxdepth 1 -name 'murmel-*.sql.gz' -mtime +14 -delete
echo "Sicherung: $f ($(du -h "$f" | cut -f1))"
# verschlüsselte Kopie außer Haus; ausgeschaltet, solange /opt/murmel/offsite/ziel.env fehlt
if [ -x "$ROOT/backup-offsite.sh" ]; then "$ROOT/backup-offsite.sh" "$f"; fi
