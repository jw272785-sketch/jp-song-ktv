# Multi-stage ARM64/AMD64 Dockerfile for Oracle ARM + 1Panel
FROM node:22-bookworm-slim AS web-builder
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
ENV VITE_BASE_PATH=/
RUN npm run build

FROM node:22-bookworm-slim AS server-builder
WORKDIR /app/render-server
COPY render-server/package.json ./
RUN npm install
COPY render-server/ ./
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app

# Install ffmpeg, CJK fonts for crisp Japanese/Chinese ASS subtitles, and latest yt-dlp
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    curl \
    ca-certificates \
    fonts-noto-cjk \
    fonts-dejavu-core \
    && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp \
    && fc-cache -fv \
    && rm -rf /var/lib/apt/lists/*

COPY --from=server-builder /app/render-server/package.json ./package.json
COPY --from=server-builder /app/render-server/node_modules ./node_modules
COPY --from=server-builder /app/render-server/dist ./dist
COPY --from=web-builder /app/web/dist ./public-web

ENV PORT=3456
ENV DATA_DIR=/data
ENV STATIC_DIR=/app/public-web

VOLUME ["/data"]
EXPOSE 3456

CMD ["node", "dist/index.js"]
