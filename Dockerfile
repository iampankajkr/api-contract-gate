FROM node:24-bookworm-slim AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS dependencies
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN pnpm build

FROM node:24-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV API_CONTRACT_GATE_DB_PATH=/app/data/api-contract-gate.db

RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs contractgate \
  && mkdir -p /app/data \
  && chown contractgate:nodejs /app/data

COPY --from=builder --chown=contractgate:nodejs /app/.next/standalone ./
COPY --from=builder --chown=contractgate:nodejs /app/.next/static ./.next/static

USER contractgate

EXPOSE 3000

CMD ["node", "server.js"]
