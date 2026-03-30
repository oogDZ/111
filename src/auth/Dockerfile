# === Builder ===
FROM node:20-slim AS builder
WORKDIR /app

# Install dependencies (layer cache: package files before code)
COPY package.json package-lock.json ./
RUN npm ci

# Copy Prisma schema and generate client
COPY prisma ./prisma
RUN npx prisma generate

# Copy source and compile TypeScript
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# === Development ===
FROM node:20-slim AS development
WORKDIR /app

RUN addgroup --system app && adduser --system --group app

COPY package.json package-lock.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src

USER app
CMD ["npx", "ts-node", "--respawn", "src/index.ts"]

# === Production ===
FROM node:20-slim AS production
WORKDIR /app

RUN addgroup --system app && adduser --system --group app

# Copy compiled output and production deps from builder
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/prisma ./prisma

USER app
CMD ["node", "dist/index.js"]
