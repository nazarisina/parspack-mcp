# syntax=docker/dockerfile:1

# ---- build: compile the catalog and the TypeScript sources -------------------
# Debian-based: the TypeScript 7 and esbuild (tsx) binaries ship glibc builds.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts: `prepare` would build before the sources are copied.
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY scripts ./scripts
COPY src ./src
COPY specs ./specs
RUN npm run build && npm prune --omit=dev

# ---- runtime: production dependencies + compiled output, non-root -----------
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/generated ./generated
# The official image ships an unprivileged "node" user (uid 1000).
USER node
# Used only with PARSPACK_TRANSPORT=http (see docs/en/configuration.md).
EXPOSE 3000
ENTRYPOINT ["node", "dist/index.js"]
