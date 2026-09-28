# syntax=docker/dockerfile:1
# Stage 1: build
FROM node:24.23.0-alpine AS builder
RUN npm install -g pnpm@10.34.9
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY apps/web/package.json ./apps/web/
COPY packages/shared/package.json ./packages/shared/
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY apps/web/ ./apps/web/
COPY packages/shared/ ./packages/shared/
ARG VITE_API_URL
ARG VITE_APP_HOST
RUN test -n "$VITE_API_URL" && test -n "$VITE_APP_HOST" \
  || { echo "Build args VITE_API_URL and VITE_APP_HOST are required" >&2; exit 1; }
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_APP_HOST=$VITE_APP_HOST

# Sentry runtime config baked into the bundle.
ARG VITE_SENTRY_DSN=
ARG VITE_SENTRY_ENVIRONMENT=
ARG VITE_SENTRY_RELEASE=
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN
ENV VITE_SENTRY_ENVIRONMENT=$VITE_SENTRY_ENVIRONMENT
ENV VITE_SENTRY_RELEASE=$VITE_SENTRY_RELEASE

# Cloudflare Turnstile site key (public, baked into the bundle). Empty
# disables the widget — in prod that desyncs us from the API middleware
# and every run comes back 403 turnstile_required, so keep this ARG
# declared even if some envs leave it empty.
ARG VITE_TURNSTILE_SITE_KEY=
ENV VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY

# Source map upload (build-time only — @sentry/vite-plugin reads process.env).
# Skipped silently when any of the three is empty; the token is a build secret.
ARG SENTRY_ORG=
ARG SENTRY_PROJECT=
ENV SENTRY_ORG=$SENTRY_ORG
ENV SENTRY_PROJECT=$SENTRY_PROJECT
# Build @dojo/shared first so vite's production resolution of the
# "default" export condition (./dist/index.js) succeeds. Without this
# the build fails with 'Failed to resolve entry for package "@dojo/shared"'.
RUN pnpm --filter=@dojo/shared build
RUN --mount=type=secret,id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN \
  pnpm --filter=@dojo/web build

# Stage 2: serve with Nginx
FROM nginx:1.31.10-alpine3.24 AS runner
RUN apk upgrade --no-cache brotli-libs busybox curl libcrypto3 libcurl libssl3 libxml2 ssl_client
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --chmod=755 apps/web/require-api-host.sh /docker-entrypoint.d/10-require-api-host.sh
# Kamal passes an empty SCROLL_FRAME_ORIGINS as a bare --env, which unsets it, and nginx
# fails on an undefined variable in the CSP. Sourced before the envsubst step.
COPY --chmod=755 apps/web/scroll-frame-origins.envsh /docker-entrypoint.d/05-scroll-frame-origins.envsh
# Run as the image's nginx user, mirroring nginxinc/nginx-unprivileged (which lags nginx releases).
RUN sed -i '/user  nginx;/d' /etc/nginx/nginx.conf \
    && sed -i 's,\(/var\)\{0\,1\}/run/nginx.pid,/tmp/nginx.pid,' /etc/nginx/nginx.conf \
    && sed -i "/^http {/a \    proxy_temp_path /tmp/proxy_temp;\n    client_body_temp_path /tmp/client_temp;\n    fastcgi_temp_path /tmp/fastcgi_temp;\n    uwsgi_temp_path /tmp/uwsgi_temp;\n    scgi_temp_path /tmp/scgi_temp;\n" /etc/nginx/nginx.conf \
    && chown -R nginx:0 /var/cache/nginx /etc/nginx \
    && chmod -R g+w /var/cache/nginx /etc/nginx
USER nginx
EXPOSE 8080
