FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY web web
RUN npm run build && npm prune --omit=dev
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg espeak-ng poppler-utils curl && rm -rf /var/lib/apt/lists/* && groupadd -g 1500 aimoh && useradd -r -u 1500 -g aimoh app
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY package.json ./
COPY server server
COPY --from=build /app/web web
COPY docs docs
RUN mkdir -p /data && chown app:aimoh /data
USER app
CMD ["bash", "-c", "umask 007; exec node --disable-warning=ExperimentalWarning server/index.js"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s CMD curl -fsS http://127.0.0.1:3000/healthz || exit 1
