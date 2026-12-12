FROM node:22-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

ARG VITE_API_BASE_URL=
ARG VITE_TRANSCRIPTION_WS_URL=
ARG VITE_AUDIO_CHUNK_INTERVAL_MS=1000
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} \
    VITE_TRANSCRIPTION_WS_URL=${VITE_TRANSCRIPTION_WS_URL} \
    VITE_AUDIO_CHUNK_INTERVAL_MS=${VITE_AUDIO_CHUNK_INTERVAL_MS}

COPY index.html ./index.html
COPY vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json ./
COPY src ./src
COPY postcss.config.js tailwind.config.js ./
RUN npm run build

FROM nginx:alpine AS runtime

RUN mkdir -p /tmp/client_temp /tmp/proxy_temp /tmp/fastcgi_temp /tmp/uwsgi_temp /tmp/scgi_temp \
    && chown -R 101:101 /tmp/client_temp /tmp/proxy_temp /tmp/fastcgi_temp /tmp/uwsgi_temp /tmp/scgi_temp

COPY --from=build --chown=101:101 /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/nginx.conf

USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=5 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/"]

CMD ["nginx", "-g", "daemon off;"]
