#!/usr/bin/env bash
# Prüft backup-offsite.sh gegen einen echten SFTP-Server im Container und spielt die Kopie in eine
# leere Datenbank zurück. Braucht docker, gpg, sftp und PostgreSQL auf localhost:5432 (CI-Dienst).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
t=$(mktemp -d)
box="murmel-offsite-test-$$"
export OFFSITE_CONF="$t/conf"
trap 'docker rm -f "$box" >/dev/null 2>&1 || true; gpgconf --homedir "$t/schluessel" --kill all 2>/dev/null || true; rm -rf "$t"' EXIT
ok() { echo "ok – $*"; }
nok() { echo "FEHLER – $*" >&2; exit 1; }
pg() { docker run --rm -i --network host -e PGPASSWORD=test postgres:18-alpine "$@"; }
box_ls() { docker exec "$box" ls -1 /home/murmel/sicherung; }

# Quelle: kleine Datenbank mit Umlauten, gesichert wie in backup.sh
f="$t/murmel-$(date +%F)-0330.sql.gz"
pg psql -qh localhost -U test -d postgres -v ON_ERROR_STOP=1 \
  -c 'drop database if exists offsite_quelle' -c 'drop database if exists offsite_ziel' \
  -c 'create database offsite_quelle' -c 'create database offsite_ziel'
pg psql -qh localhost -U test -d offsite_quelle -v ON_ERROR_STOP=1 \
  -c "create table spieler(id int primary key, name text); insert into spieler values (1,'Käthe'),(2,'Jörg')"
pg pg_dump -h localhost -U test -d offsite_quelle --no-owner | gzip -9 > "$f"

# ohne Einrichtung: still überspringen
"$here/backup-offsite.sh" "$f" | grep -q 'nicht eingerichtet' || nok "ohne ziel.env"
ok "ohne Einrichtung ausgeschaltet"

# Schlüsselpaar: der „Server“ bekommt nur den öffentlichen Teil
mkdir -m 700 "$t/schluessel" "$OFFSITE_CONF"
gpg --homedir "$t/schluessel" --batch --quiet --passphrase '' --quick-generate-key 'Murmel Test' default default never
gpg --homedir "$t/schluessel" --armor --export > "$OFFSITE_CONF/empfaenger.asc"

# SFTP-Server mit Passwort, nur auf localhost
docker run -d --name "$box" -p 127.0.0.1::22 alpine:3 sh -c '
  apk add -q --no-cache openssh-server openssh-sftp-server && ssh-keygen -q -A &&
  adduser -D murmel && echo "murmel:geheim 1" | chpasswd 2>/dev/null &&
  mkdir -p /home/murmel/sicherung && chown murmel /home/murmel/sicherung &&
  exec /usr/sbin/sshd -D -e' >/dev/null
port=$(docker port "$box" 22/tcp | head -1 | sed 's/.*://')
for _ in $(seq 60); do ssh-keyscan -p "$port" -t ed25519 127.0.0.1 > "$OFFSITE_CONF/known_hosts" 2>/dev/null && [ -s "$OFFSITE_CONF/known_hosts" ] && break; sleep 1; done
printf 'OFFSITE_HOST=127.0.0.1\nOFFSITE_PORT=%s\nOFFSITE_USER=murmel\nOFFSITE_DIR=sicherung\n' "$port" > "$OFFSITE_CONF/ziel.env"
printf 'geheim 1\n' | "$here/backup-offsite.sh" --passwort >/dev/null
[ "$(stat -c %a "$OFFSITE_CONF/passwort")" = 600 ] || nok "Passwortdatei lesbar für andere"

# hochladen; Altes verschwindet, Fremdes und Neueres bleibt
old="murmel-$(date -d '-14 days' +%F)-0330.sql.gz.gpg"
new="murmel-$(date -d '-13 days' +%F)-0330.sql.gz.gpg"
docker exec "$box" sh -c "cd /home/murmel/sicherung && touch $old $new fremd.txt && chown murmel *"
"$here/backup-offsite.sh" "$f"
"$here/backup-offsite.sh" "$f" >/dev/null # zweiter Lauf mit gleichem Namen
want=$(printf '%s\n' fremd.txt "$(basename "$f").gpg" "$new" | sort)
[ "$(box_ls | sort)" = "$want" ] || nok "Inhalt am Ziel: $(box_ls | tr '\n' ' ')"
ok "hochgeladen, nur alte eigene Kopien gelöscht"

# Rücksicherung: Kopie holen, entschlüsseln, in leere Datenbank einspielen
docker cp -q "$box:/home/murmel/sicherung/$(basename "$f").gpg" "$t/kopie.gpg"
! gzip -t "$t/kopie.gpg" 2>/dev/null || nok "Kopie ist nicht verschlüsselt"
gpg --homedir "$t/schluessel" --batch --quiet --decrypt "$t/kopie.gpg" | gunzip | pg psql -qh localhost -U test -d offsite_ziel -v ON_ERROR_STOP=1 >/dev/null
got=$(pg psql -Ath localhost -U test -d offsite_ziel -c "select string_agg(name, ',' order by id) from spieler")
[ "$got" = 'Käthe,Jörg' ] || nok "Rücksicherung: $got"
ok "Rücksicherung in leere Datenbank"

# Fehler müssen auffallen
mkdir "$t/leer"
if OFFSITE_CONF="$OFFSITE_CONF" "$here/backup-offsite.sh" "$t/leer/anders.gz" >/dev/null 2>&1; then nok "fremder Dateiname angenommen"; fi
echo falsch > "$OFFSITE_CONF/passwort"
if "$here/backup-offsite.sh" "$f" >/dev/null 2>&1; then nok "falsches Passwort unbemerkt"; fi
echo 'geheim 1' > "$OFFSITE_CONF/passwort"
ssh-keygen -q -t ed25519 -N '' -f "$t/fremd"
echo "[127.0.0.1]:$port $(cut -d' ' -f1,2 "$t/fremd.pub")" > "$OFFSITE_CONF/known_hosts"
if "$here/backup-offsite.sh" "$f" >/dev/null 2>&1; then nok "fremder Serverschlüssel angenommen"; fi
ok "falscher Name, falsches Passwort und fremder Server werden abgelehnt"

pg psql -qh localhost -U test -d postgres -c 'drop database offsite_quelle' -c 'drop database offsite_ziel'
