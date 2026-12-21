ARG BASE_IMAGE=caddy:2-alpine
FROM ${BASE_IMAGE}
USER 0
# Sicherheitsstand vom 21.12.2026 auch bei einem alten Basisimage erzwingen.
# Neue Alpine-Zweige erst nach Prüfung ihrer eigenen Paketrevisionen zulassen.
RUN set -eu; \
    case "$(cut -d. -f1,2 /etc/alpine-release)" in \
      3.22) bb=1.37.0-r24; libc=1.2.5-r13 ;; \
      3.23) bb=1.37.0-r34; libc=1.2.5-r24 ;; \
      3.24) bb=1.37.0-r35; libc=1.2.6-r3 ;; \
      3.25) bb=1.38.0-r13; libc=1.2.6-r7 ;; \
      *) echo "Alpine-Zweig ungeprüft" >&2; exit 1 ;; \
    esac; \
    apk --no-cache upgrade; \
    apk info -e "busybox>=$bb"; \
    apk info -e "musl>=$libc"; \
    apk info -e 'libcrypto3>=3.5.10-r0'; \
    if apk info -e libssl3; then apk info -e 'libssl3>=3.5.10-r0'; fi
# Den Laufzeitbenutzer des jeweiligen Herstellerimages wiederherstellen.
ARG RUNTIME_USER=0
USER ${RUNTIME_USER}
