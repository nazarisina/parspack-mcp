# syntax=docker/dockerfile:1
# parspack-mcp image, built from the monorepo root:  docker build -t parspack-mcp .

# ---- build: generate the catalog, typecheck, bundle core into one file, pack -------------
# Debian-based: the TypeScript 7 and esbuild binaries ship glibc builds.
FROM node:22-slim AS build
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY packages/mcp/package.json packages/mcp/
COPY packages/cli/package.json packages/cli/
# --ignore-scripts: nothing to build before the sources are copied.
RUN npm ci --ignore-scripts
COPY scripts ./scripts
COPY packages/core ./packages/core
COPY packages/mcp ./packages/mcp
RUN npm run build -w parspack-mcp \
 && npm pack -w parspack-mcp --pack-destination /tmp \
 && mv /tmp/parspack-mcp-*.tgz /tmp/parspack-mcp.tgz

# ---- runtime: the packed package exactly as npm users get it, non-root ------------------
FROM node:22-alpine
ENV NODE_ENV=production
COPY --from=build /tmp/parspack-mcp.tgz /tmp/parspack-mcp.tgz
RUN npm install -g /tmp/parspack-mcp.tgz && rm /tmp/parspack-mcp.tgz && npm cache clean --force
# The official image ships an unprivileged "node" user (uid 1000).
USER node
WORKDIR /home/node
# Used only with PARSPACK_TRANSPORT=http (see packages/mcp/docs/en/configuration.md).
EXPOSE 3000
ENTRYPOINT ["parspack-mcp"]
