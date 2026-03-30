# === Builder ===
FROM node:20-slim AS builder
WORKDIR /app

# Install dependencies (layer cache: package files before code)
COPY package.json package-lock.json ./
RUN npm ci

# Copy source and build
COPY tsconfig.json ./
COPY vite.config.ts ./
COPY index.html ./
COPY src ./src
COPY public ./public
RUN npm run build

# === Development ===
FROM node:20-slim AS development
WORKDIR /app

RUN addgroup --system app && adduser --system --group app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY vite.config.ts ./
COPY index.html ./
COPY src ./src
COPY public ./public

USER app
CMD ["npx", "vite", "--host", "0.0.0.0", "--port", "5173"]

# === Production ===
FROM node:20-slim AS production
WORKDIR /app

RUN addgroup --system app && adduser --system --group app

# Serve built assets (use serve or nginx — serve used here for node consistency)
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json

USER app
CMD ["npx", "serve", "-s", "dist", "-l", "5173"]
