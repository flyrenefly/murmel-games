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
# BuildKit kann für denselben Inhalt neue Herkunftsnachweise und damit
# neue Index-IDs erzeugen. Das Laufzeitimage bleibt dann unverändert.
# Nur lokal vergleichen, keine Image-Konfiguration ins Protokoll schreiben.
runtime() {
  docker image inspect --format '{{.Os}} {{.Architecture}} {{json .RootFS}} {{json .Config}}' "$1" | sha256sum
}
publish() {
  local candidate="$1" tag="$2" before after
  after=$(runtime "$candidate")
  if before=$(runtime "$tag" 2>/dev/null) && [[ "$before" == "$after" ]]; then
    return 0
  fi
  docker tag "$candidate" "$tag"
}
# Erst nach drei erfolgreichen Builds freigeben.
publish "$caddy" murmel-local-caddy:secured
publish "$turn" murmel-local-turn:secured
publish "$db" murmel-local-db:secured
