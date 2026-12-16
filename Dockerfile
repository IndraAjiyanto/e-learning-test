# syntax=docker/dockerfile:1.7
#
# Image production elearning-kesatria.
#   docker build -t elearning-kesatria:latest .
# Detail deploy & tuning: docker/README.md

ARG NODE_IMAGE=node:24-bookworm-slim

# ---------------------------------------------------------------------------
# 1) deps: install semua dependency (termasuk dev, untuk build)
# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app

# Toolchain untuk modul native (canvas, bcrypt, sharp) kalau prebuilt
# binary tidak tersedia dan harus dikompilasi.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      build-essential python3 pkg-config \
      libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

# ---------------------------------------------------------------------------
# 2) build: compile Nest + tailwind + bundle esbuild, lalu buang devDeps
# ---------------------------------------------------------------------------
FROM deps AS build
COPY . .
RUN npm run build \
 && npm prune --omit=dev --no-audit --no-fund

# ---------------------------------------------------------------------------
# 3) runtime
# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
WORKDIR /app

# Versi major pg_dump untuk fitur backup database (DatabaseBackupService).
# HARUS sama dengan major version server Postgres: pg_dump lebih lama menolak
# server yang lebih baru, dan dump dari pg_dump yang lebih baru bisa gagal
# di-restore ke server yang lebih lama.
ARG PG_CLIENT_VERSION=17

ENV NODE_ENV=production \
    PORT=3069 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    LIBREOFFICE_PATH=/usr/bin/soffice \
    LIBREOFFICE_TEMP_DIR=/tmp \
    TZ=Asia/Jakarta

# - tini            : PID 1 yang meneruskan SIGTERM & membersihkan zombie
#                     (soffice/chromium child process)
# - libreoffice     : konversi PPT/PPTX -> PDF (materi)
# - poppler-utils   : pdftoppm, PDF -> PNG per slide
# - lib cairo/pango : runtime node-canvas
# - fonts           : supaya PDF sertifikat/konversi tidak jatuh ke font kotak
# - postgresql-client: pg_dump untuk backup database, dari repo resmi PGDG
#                     (Debian bookworm hanya punya versi 15)
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-common ca-certificates \
 && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
 && apt-get install -y --no-install-recommends \
      "postgresql-client-${PG_CLIENT_VERSION}" \
      tini tzdata \
      libreoffice-impress libreoffice-writer \
      poppler-utils \
      libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 \
      fonts-liberation fonts-dejavu-core fonts-noto-core \
 && rm -rf /var/lib/apt/lists/*

COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/node_modules ./node_modules

# Chromium untuk render PDF sertifikat. Pakai build milik Playwright supaya
# versinya pasti cocok dengan library playwright di package-lock. Symlink ke
# /usr/local/bin/chromium karena path itu yang dicari CertificatesService
# sebelum fallback lain (termasuk @sparticuz yang khusus Lambda).
RUN npx --no-install playwright install --with-deps --no-shell chromium \
 && CHROME_BIN="$(find /ms-playwright -type f -name chrome -path '*chromium-*' ! -path '*headless_shell*' | head -n1)" \
 && test -n "$CHROME_BIN" \
 && ln -sf "$CHROME_BIN" /usr/local/bin/chromium \
 && chmod -R a+rX /ms-playwright \
 && rm -rf /var/lib/apt/lists/* /root/.cache /tmp/*

# dist: hasil compile. src: view .hbs, public (css/js hasil build), asset,
# font & i18n dibaca dari process.cwd()/src saat runtime.
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/src ./src

# Folder upload: dipasang sebagai volume di docker-compose supaya dipakai
# bersama semua replika dan tidak hilang saat container diganti.
RUN mkdir -p /app/uploads /app/public/asset \
 && chown -R node:node /app/uploads /app/public

USER node
EXPOSE 3069

HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3069)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/main.js"]
