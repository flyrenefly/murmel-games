#!/usr/bin/env bash
# Verschlüsselte Kopie der Datenbanksicherung außer Haus (docs/SERVER.md, „Sicherung außer Haus“).
#   backup-offsite.sh <murmel-JJJJ-MM-TT-HHMM.sql.gz>   verschlüsseln, hochladen, prüfen, Altes löschen
#   backup-offsite.sh --passwort                        SFTP-Passwort verdeckt einlesen und ablegen
# Einrichtung in /opt/murmel/offsite/: ziel.env, known_hosts, empfaenger.asc (nur der ÖFFENTLICHE
# Schlüssel) und passwort oder id_ed25519. Ohne ziel.env ist die Kopie ausgeschaltet.
set -euo pipefail
umask 077
CONF="${OFFSITE_CONF:-/opt/murmel/offsite}"
KEEP_DAYS=14 # wie die Sicherungen auf dem Server
NAME='murmel-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{4}\.sql\.gz'

log() { echo "[offsite] $*"; }
fail() { log "FEHLER: $*" >&2; exit 1; }

if [ "${1:-}" = "--passwort" ]; then
  mkdir -p "$CONF"
  read -rsp 'SFTP-Passwort (unsichtbar): ' p; echo
  [ -n "$p" ] || fail "leere Eingabe"
  printf '%s\n' "$p" > "$CONF/passwort"
  log "gespeichert"
  exit 0
fi

file="${1:?Aufruf: backup-offsite.sh <Sicherung>}"
[ -f "$CONF/ziel.env" ] || { log "nicht eingerichtet, übersprungen"; exit 0; }
name=$(basename "$file")
[[ "$name" =~ ^$NAME$ ]] || fail "unerwarteter Dateiname: $name"

# shellcheck source=/dev/null
. "$CONF/ziel.env" # OFFSITE_HOST, OFFSITE_USER, OFFSITE_DIR, OFFSITE_PORT (sonst 22)
: "${OFFSITE_HOST:?fehlt in ziel.env}" "${OFFSITE_USER:?fehlt in ziel.env}" "${OFFSITE_DIR:?fehlt in ziel.env}"
[[ "$OFFSITE_DIR" =~ ^[A-Za-z0-9._/-]+$ ]] || fail "OFFSITE_DIR: nur Buchstaben, Ziffern und . _ / -"
[ -s "$CONF/known_hosts" ] || fail "known_hosts fehlt"
[ -s "$CONF/empfaenger.asc" ] || fail "empfaenger.asc fehlt"
! grep -q 'PRIVATE KEY' "$CONF/empfaenger.asc" || fail "empfaenger.asc enthält einen privaten Schlüssel"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

opts=(-q -P "${OFFSITE_PORT:-22}" -oStrictHostKeyChecking=yes -oUserKnownHostsFile="$CONF/known_hosts"
  -oGlobalKnownHostsFile=/dev/null -oConnectTimeout=30 -oServerAliveInterval=15 -oServerAliveCountMax=4)
if [ -f "$CONF/id_ed25519" ]; then
  opts+=(-oBatchMode=yes -oIdentitiesOnly=yes -i "$CONF/id_ed25519")
elif [ -f "$CONF/passwort" ]; then
  # sftp -b verbietet Passwörter; die erste BatchMode-Angabe gewinnt. Das Passwort steht nie in ps.
  printf '#!/bin/sh\ncat "$OFFSITE_PASSWORT_DATEI"\n' > "$tmp/askpass"
  chmod 700 "$tmp/askpass"
  export OFFSITE_PASSWORT_DATEI="$CONF/passwort" SSH_ASKPASS="$tmp/askpass" SSH_ASKPASS_REQUIRE=force
  opts+=(-oBatchMode=no -oNumberOfPasswordPrompts=1 -oPubkeyAuthentication=no)
else
  fail "weder id_ed25519 noch passwort vorhanden"
fi
remote() { sftp "${opts[@]}" -b - "$OFFSITE_USER@$OFFSITE_HOST"; } # Befehle über stdin

mkdir "$tmp/gpg"
gpg --homedir "$tmp/gpg" --batch --quiet --trust-model always --recipient-file "$CONF/empfaenger.asc" \
  --output "$tmp/$name.gpg" --encrypt "$file"

# erst hochladen und zurücklesen, dann unter dem endgültigen Namen ablegen
remote >/dev/null <<EOF || fail "Hochladen gescheitert"
cd $OFFSITE_DIR
put $tmp/$name.gpg $name.gpg.part
get $name.gpg.part $tmp/zurueck
-rm $name.gpg
rename $name.gpg.part $name.gpg
EOF
cmp -s "$tmp/$name.gpg" "$tmp/zurueck" || fail "Kopie weicht ab"
log "hochgeladen und geprüft: $name.gpg"

# Altes löschen (nach spätestens 14 Tagen, siehe Datenschutzerklärung): nur genau unser Namensmuster
limit=$(date -d "-$KEEP_DAYS days" +%F)
printf 'cd %s\nls -1\n' "$OFFSITE_DIR" | remote > "$tmp/liste" || fail "Auflisten gescheitert"
{ grep -oE "^$NAME\.gpg[[:space:]]*$" "$tmp/liste" || true; } | tr -d ' \t\r' | while read -r old; do
  if [[ ! "${old:7:10}" > "$limit" ]]; then echo "rm $old"; fi
done > "$tmp/alt"
if [ -s "$tmp/alt" ]; then
  { echo "cd $OFFSITE_DIR"; cat "$tmp/alt"; } | remote >/dev/null || fail "Aufräumen gescheitert"
  log "$(wc -l < "$tmp/alt") alte Kopien gelöscht"
fi
