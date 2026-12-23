#!/usr/bin/env bash
# Prüft backup.sh mit einem nachgestellten docker: Mail nur bei Fehlern, der Fehlercode bleibt erhalten.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
export MURMEL_ROOT="$t/root" MURMEL_BACKUP_DIR="$t/sicherungen" MAIL="$t/mail"
mkdir "$t/bin" "$MURMEL_ROOT"
nok() { echo "FEHLER – $*" >&2; cat "$t/aus" >&2; exit 1; }
cat > "$t/bin/docker" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *' pg_dump '*) [ "${DUMP:-ok}" = ok ] || { echo 'pg_dump: Verbindung abgelehnt' >&2; exit 1; }; echo 'select 1;' ;;
  *' run --rm -T --no-deps sicherung-mail') cat > "$MAIL"; exit "${MAIL_RC:-0}" ;;
  *) echo "unerwartet: $*" >&2; exit 99 ;;
esac
EOF
offsite() { printf '#!/usr/bin/env bash\necho "[offsite] %s"\nexit %s\n' "$1" "$2" > "$MURMEL_ROOT/backup-offsite.sh"; chmod +x "$MURMEL_ROOT/backup-offsite.sh"; }
lauf() { rm -rf "$MAIL" "$MURMEL_BACKUP_DIR"; rc=0; PATH="$t/bin:$PATH" "$here/backup.sh" > "$t/aus" 2>&1 || rc=$?; }
fertig() { find "$MURMEL_BACKUP_DIR" -name 'murmel-*.sql.gz' | wc -l | tr -d ' '; }
chmod +x "$t/bin/docker"

offsite 'hochgeladen' 0; lauf
[ "$rc" = 0 ] && [ ! -e "$MAIL" ] && [ "$(fertig)" = 1 ] || nok "Erfolg: rc=$rc"
echo "ok – Erfolg ohne Mail"

offsite 'FEHLER: Hochladen gescheitert' 1; lauf
[ "$rc" = 1 ] && grep -q 'Hochladen gescheitert' "$MAIL" && grep -q '^Sicherung: ' "$MAIL" && [ "$(fertig)" = 1 ] || nok "Kopie gescheitert: rc=$rc"
echo "ok – Kopie gescheitert: Mail, Sicherung auf dem Server bleibt"

offsite 'darf nicht laufen' 0; DUMP=kaputt lauf
[ "$rc" != 0 ] && grep -q 'Verbindung abgelehnt' "$MAIL" && ! grep -q 'darf nicht laufen' "$MAIL" && [ "$(fertig)" = 0 ] || nok "Dump gescheitert: rc=$rc"
echo "ok – Sicherung gescheitert: Mail"

offsite 'FEHLER: x' 3; MAIL_RC=1 lauf
[ "$rc" = 3 ] && grep -q 'nicht verschickt' "$t/aus" || nok "Mail gescheitert: rc=$rc"
echo "ok – auch ohne Mail bleibt der Fehler sichtbar"
