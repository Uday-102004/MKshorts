FROM node:22-bookworm-slim

ENV PATH="/usr/local/bin:/usr/bin:${PATH}"

# Install modern FFmpeg (with libdav1d + libass) and fonts for captions/emojis
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    ca-certificates \
    fonts-dejavu-core \
    fonts-noto-color-emoji \
  && rm -rf /var/lib/apt/lists/*

# Verify FFmpeg before running npm install
RUN ffmpeg -version

WORKDIR /app

# Install dependencies first for Docker layer caching
COPY package*.json ./
COPY server/package*.json ./server/
COPY client/package*.json ./client/

RUN npm ci || npm install
RUN npm --prefix server ci || npm --prefix server install
RUN npm --prefix client ci || npm --prefix client install

# Copy source and build production bundles
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3001
ENV FFMPEG_PATH=/usr/bin/ffmpeg
ENV FFPROBE_PATH=/usr/bin/ffprobe

EXPOSE 3001

CMD ["npm", "start"]
