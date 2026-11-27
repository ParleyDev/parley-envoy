# Envoy has no runtime dependencies: Node runs the TypeScript directly and brings fetch, WebSocket and SQLite.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
RUN mkdir /data && chown node:node /data
ENV ENVOY_DB=/data/envoy.db
VOLUME /data
USER node
CMD ["node", "--disable-warning=ExperimentalWarning", "src/index.ts"]
