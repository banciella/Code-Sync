# ---------- 1) Build do frontend (React + Vite) ----------
FROM node:20-bookworm-slim AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---------- 2) Backend (Express + Socket.IO + node-pty) ----------
FROM node:20-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ bash git ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY backend/ ./
COPY --from=web /app/frontend/dist ./public
ENV NODE_ENV=production CS_WORKDIR=/tmp/codesync
RUN mkdir -p /tmp/codesync && chown -R node:node /tmp/codesync
USER node
EXPOSE 10000
CMD ["node", "src/index.js"]
