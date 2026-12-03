FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && cp src/db/schema.sql dist/db/schema.sql

FROM node:22-alpine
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
