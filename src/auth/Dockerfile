# === Builder ===
FROM node:20-alpine AS builder
WORKDIR /app

# Copy root-level config for TypeScript and workspaces
COPY package.json tsconfig.base.json ./

# Copy shared types (required for @shared/game alias)
COPY shared/ ./shared/

# Copy auth service files
COPY src/auth/package.json ./src/auth/package.json
COPY src/auth/package-lock.json* ./src/auth/

# Install dependencies
WORKDIR /app/src/auth
RUN npm ci

# Copy auth source
WORKDIR /app
COPY src/auth/tsconfig.json ./src/auth/tsconfig.json
COPY src/auth/prisma/ ./src/auth/prisma/
COPY src/auth/src/ ./src/auth/src/

# Generate Prisma client
WORKDIR /app/src/auth
RUN npx prisma generate --schema=prisma/schema.prisma

# Compile TypeScript
RUN npm run build

# === Production runner ===
FROM node:20-alpine AS production
WORKDIR /app

RUN addgroup --system app && adduser --system --ingroup app app

# Copy compiled output and production deps
COPY --from=builder /app/src/auth/dist ./dist
COPY --from=builder /app/src/auth/node_modules ./node_modules
COPY --from=builder /app/src/auth/package.json ./package.json
COPY --from=builder /app/src/auth/prisma ./prisma

USER app

EXPOSE 3001
CMD ["node", "dist/index.js"]
