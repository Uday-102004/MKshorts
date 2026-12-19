FROM node:22-bookworm-slim

ENV PATH="/usr/local/bin:/usr/bin:${PATH}"

# Install modern FFmpeg (with libdav1d + libass), Python 3 + `python` binary, fonts for captions/emojis, and yt-dlp
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python-is-python3 \
    curl \
    ca-certificates \
    fonts-dejavu-core \
    fonts-noto-color-emoji \
  && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp \
  && ln -sf /usr/bin/python3 /usr/local/bin/python \
  && rm -rf /var/lib/apt/lists/*

# Verify required binaries before running npm install
RUN command -v python \
  && python --version \
  && command -v python3 \
  && ffmpeg -version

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
ENV YTDLP_PATH=/usr/local/bin/yt-dlp

EXPOSE 3001

CMD ["npm", "start"]
