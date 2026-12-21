#!/usr/bin/env bash
# Vor dem Umschalten alle drei Images prüfen. Keine Dateien oder Zugangsdaten
# aus dem Serververzeichnis als Build-Kontext an den Docker-Daemon übertragen.
set -euo pipefail
cd "$(dirname "$0")"
build() {
  docker build -q --build-arg "BASE_IMAGE=$1" --build-arg "RUNTIME_USER=$2" - < infra.Dockerfile
}
caddy=$(build caddy:2-alpine 0)
turn=$(build coturn/coturn:4.19.2-alpine nobody:nogroup)
db=$(build postgres:18-alpine 0)
# Tags erst nach drei erfolgreichen Builds ändern. Identische IDs bewirken
# bei einem reinen Spielupdate keine Neuerstellung der Infrastruktur.
docker tag "$caddy" murmel-local-caddy:secured
docker tag "$turn" murmel-local-turn:secured
docker tag "$db" murmel-local-db:secured
