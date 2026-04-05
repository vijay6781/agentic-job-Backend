# ─── Stage 1: Builder ─────────────────────────────────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

# ─── Stage 2: Runner ──────────────────────────────────────────────────────────
FROM node:20-alpine
WORKDIR /app

# Install chromium for Playwright (scraping fallback)
RUN apk add --no-cache chromium nss freetype harfbuzz ca-certificates ttf-freefont
ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium-browser

COPY --from=builder /app/node_modules ./node_modules
COPY . .

# Create logs dir
RUN mkdir -p logs

EXPOSE 3000

# Default: start API server
# For workers: override CMD with: node src/queues/worker.js
CMD ["node", "src/app.js"]
