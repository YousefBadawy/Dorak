# syntax=docker/dockerfile:1
# Dorak API + the built web app, one image. Postgres runs separately (see docker-compose.yml).
#   docker build -t dorak-api .

# ---- install every workspace (dev tools included) to build the web app
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --ignore-scripts --no-audit --no-fund

FROM deps AS web
COPY packages/core packages/core
COPY apps/web apps/web
# Same-origin build: the API serves it, so no VITE_API_URL is needed.
RUN npm run build --workspace @dorak/web

# ---- runtime: production dependencies of the API only
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=8787
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund --workspace @dorak/api && npm cache clean --force
COPY packages/core/src packages/core/src
COPY apps/api/tsconfig.json apps/api/
COPY apps/api/src apps/api/src
COPY --from=web /app/apps/web/dist apps/web/dist
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:8787/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--import", "tsx", "apps/api/src/server.ts"]
