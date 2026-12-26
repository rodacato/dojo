# Stage 1: base with pnpm
FROM node:24.24.0-alpine AS base
RUN npm install -g pnpm@10.34.9
WORKDIR /app

# Stage 2: install all dependencies (including dev — needed for build)
FROM base AS deps
COPY .npmrc pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared/package.json ./packages/shared/
RUN pnpm install --frozen-lockfile

# Stage 3: build
FROM deps AS builder
COPY tsconfig.base.json ./
COPY apps/api/ ./apps/api/
COPY packages/shared/ ./packages/shared/
RUN pnpm --filter=@dojo/shared build
RUN pnpm --filter=@dojo/api build

# Stage 4: production dependencies only
FROM base AS prod-deps
COPY .npmrc pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared/package.json ./packages/shared/
RUN pnpm install --frozen-lockfile --prod

# Stage 5: production runtime (no source, no dev tools, no package managers)
FROM node:24.24.0-alpine AS runner
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/apps/api/dist ./dist
COPY --from=builder /app/apps/api/src/infrastructure/persistence/drizzle/migrations ./dist/infrastructure/persistence/drizzle/migrations
COPY --from=prod-deps /app/node_modules ./node_modules
# Replace the pnpm symlink with the built shared package so `require('@dojo/shared')`
# resolves at runtime (runner stage does not preserve the monorepo layout).
RUN rm -rf ./node_modules/@dojo/shared
COPY --from=builder /app/packages/shared/package.json ./node_modules/@dojo/shared/package.json
COPY --from=builder /app/packages/shared/dist ./node_modules/@dojo/shared/dist
# Drop to the unprivileged `node` user (present in node:alpine). Copied files
# are world-readable and the app binds 3001 (>1024), so no chown is needed.
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3001/health || exit 1
CMD ["node", "dist/index.js"]
