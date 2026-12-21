# Murmel-API: Node 24 führt TypeScript direkt aus (Type-Stripping), kein Build-Schritt.
FROM node:24.24.0-alpine AS runtime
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
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
# keine Installationsskripte von Abhängigkeiten ausführen, nur Laufzeit-Pakete
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY src ./src
COPY migrations ./migrations
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
CMD ["node", "src/index.ts"]
