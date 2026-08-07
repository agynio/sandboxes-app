# syntax=docker/dockerfile:1.7

FROM --platform=$BUILDPLATFORM node:20-slim AS build

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# corepack fetches the pnpm named in packageManager on first use, and asks
# before doing so unless told not to — a prompt no build has anyone to answer.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0

RUN corepack enable

COPY package.json pnpm-lock.yaml .npmrc ./

RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm generate

RUN pnpm build

FROM nginx:1.27-alpine AS runtime

COPY docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY --chmod=755 docker/40-generate-env.sh /docker-entrypoint.d/40-generate-env.sh

COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 3000
