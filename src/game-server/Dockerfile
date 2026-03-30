# === Builder ===
FROM node:20-alpine AS builder
WORKDIR /app

# Copy root-level config for TypeScript and workspaces
COPY package.json tsconfig.base.json ./

# Copy shared types (required for @shared/game alias)
COPY shared/ ./shared/

# Copy game-server files
COPY src/game-server/package.json ./src/game-server/package.json
COPY src/game-server/package-lock.json* ./src/game-server/

# Install dependencies
WORKDIR /app/src/game-server
RUN npm ci

# Copy game-server source
WORKDIR /app
COPY src/game-server/tsconfig.json ./src/game-server/tsconfig.json
COPY src/game-server/src/ ./src/game-server/src/

# Compile TypeScript
WORKDIR /app/src/game-server
RUN npm run build

# === Production runner ===
FROM node:20-alpine AS production
WORKDIR /app

RUN addgroup --system app && adduser --system --ingroup app app

# Copy compiled output and production deps
COPY --from=builder /app/src/game-server/dist ./dist
COPY --from=builder /app/src/game-server/node_modules ./node_modules
COPY --from=builder /app/src/game-server/package.json ./package.json

USER app

EXPOSE 3000
CMD ["node", "dist/index.js"]
