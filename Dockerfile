FROM node:22-slim

WORKDIR /app

# Install production + build dependencies deterministically
COPY package.json bun.lock* package-lock.json* ./
RUN npm install --no-audit --no-fund

# Copy application source
COPY . .

# Build Vite SPA and PWA assets into dist/
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["node", "server.ts"]
