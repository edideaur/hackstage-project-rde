# Quorum container image (EDI-29).
#
# The app is one Bun process. This image installs the locked production
# dependencies in a separate stage and runs the same entrypoint as
# `bun run start` (`bun ./server.ts`). That keeps the image usable with either
# Postgres (DATABASE_URL, the production path) or PGlite on a mounted volume.
# The standalone `dist/gallery` binary is the systemd path in docs/deploy.md;
# it cannot embed PGlite's wasm assets, so the image runs from source instead.
#
# Build:  docker build -t quorum:local .
# Run:    docker run --rm --env-file .env -p 127.0.0.1:3000:3000 quorum:local
#
# No secrets, .env files, runtime databases, proofs or logs are copied into the
# image: see .dockerignore. The process runs as an unprivileged user and writes
# only under /var/lib/quorum (a volume) and /tmp (tmpfs), so the root filesystem
# can be mounted read-only.

FROM docker.io/oven/bun:1.4.5-alpine AS deps

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM docker.io/oven/bun:1.4.5-alpine AS runtime

# ca-certificates is needed for outbound HTTPS (Sentry, Resend, an LLM endpoint).
# The fixed UID/GID makes volume ownership predictable on the host.
RUN apk upgrade --no-cache \
  && apk add --no-cache ca-certificates ffmpeg python3 \
  && apk add --no-cache --virtual .radio-build py3-pip \
  && python3 -m venv --without-pip /opt/quorum-radio \
  && python3 -m pip --python /opt/quorum-radio/bin/python install --no-cache-dir --only-binary=:all: shazamio==0.9.0 \
  && apk del .radio-build \
  && addgroup -S -g 10001 quorum \
  && adduser -S -D -H -u 10001 -G quorum -h /app -s /sbin/nologin quorum \
  && mkdir -p /var/lib/quorum \
  && chown quorum:quorum /var/lib/quorum \
  && chmod 750 /var/lib/quorum

WORKDIR /app

# Production dependencies from the locked install. Copy the application after,
# so a source-only change does not reinstall node_modules.
COPY --from=deps --chown=quorum:quorum /app/node_modules ./node_modules
COPY --chown=quorum:quorum . .

# Runtime paths. The auth SQLite file, membership proofs and an optional PGlite
# database all live under the same persistent volume; nothing is baked in.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    HOME=/tmp \
    RADIO_PYTHON=/opt/quorum-radio/bin/python \
    PGLITE_DATA_DIR=/var/lib/quorum/pglite \
    PROOF_STORAGE_DIR=/var/lib/quorum/proofs

USER quorum

EXPOSE 3000

# Uses Bun itself, so the image needs no curl/wget. /api/health also proves the
# database opened; a failing database therefore fails the container healthcheck.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

STOPSIGNAL SIGTERM
CMD ["bun", "./server.ts"]
