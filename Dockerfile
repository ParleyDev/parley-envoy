# 1. Build the dashboard (React) into static files.
FROM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web ./
RUN npm run build

# 2. Envoy itself has no runtime dependencies: Node runs the TypeScript directly and brings fetch, WebSocket and
#    SQLite. The dashboard is served from web/dist when ENVOY_CLIENT_SECRET is set.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY --from=web /web/dist ./web/dist
RUN mkdir /data && chown node:node /data
ENV ENVOY_DB=/data/envoy.db
VOLUME /data
EXPOSE 3000
USER node
CMD ["node", "--disable-warning=ExperimentalWarning", "src/index.ts"]
