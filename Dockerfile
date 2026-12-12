FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY backend/prisma ./backend/prisma
RUN npm ci --workspace backend --omit=dev && npm run db:generate -w backend && npm cache clean --force
COPY backend/src ./backend/src
WORKDIR /app/backend
ENV NODE_ENV=production
USER node
CMD ["/usr/local/bin/node", "/app/backend/src/server.js"]
