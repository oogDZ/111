# === Dev stage (Vite dev server for docker-compose.dev.yml) ===
FROM node:20-alpine AS dev
WORKDIR /app

# Copy root-level config for TypeScript and workspaces
COPY package.json tsconfig.base.json ./

# Copy shared types (required for @shared/game alias)
COPY shared/ ./shared/

# Copy game-client files
COPY src/game-client/package.json ./src/game-client/package.json
COPY src/game-client/package-lock.json* ./src/game-client/

# Install dependencies
WORKDIR /app/src/game-client
RUN npm install

# Copy game-client source
WORKDIR /app
COPY src/game-client/ ./src/game-client/

WORKDIR /app/src/game-client

EXPOSE 5173
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# === Build stage (compile Vue app to static assets) ===
FROM node:20-alpine AS build-stage
WORKDIR /app

# Copy root-level config for TypeScript and workspaces
COPY package.json tsconfig.base.json ./

# Copy shared types
COPY shared/ ./shared/

COPY src/game-client/package.json ./src/game-client/package.json
COPY src/game-client/package-lock.json* ./src/game-client/

WORKDIR /app/src/game-client
RUN npm install

WORKDIR /app
COPY src/game-client/ ./src/game-client/

WORKDIR /app/src/game-client
RUN npm run build

# === Production stage (nginx to serve static assets) ===
FROM nginx:alpine AS production
COPY --from=build-stage /app/src/game-client/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
