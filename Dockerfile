# Base pinned by digest (review D3, 2026-12-08): the floating node:22-alpine moved to an Alpine release
# without postgresql16-client and the main image build failed. This digest is the one the last green
# image build used (CI run 2026-12-04). Update it deliberately, together with the apk package below.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && cp src/db/schema.sql dist/db/schema.sql

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a
WORKDIR /app
ENV NODE_ENV=production
# pg_dump / pg_restore for the backup service (same major version as the postgres:16 server).
RUN apk add --no-cache postgresql16-client
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
# Named volumes copy this ownership on first mount, so the node user can write downloaded data.
RUN mkdir -p /data && chown node:node /data
USER node
# Overridden per service in docker-compose.yml
CMD ["node", "dist/cli/engine.js"]
