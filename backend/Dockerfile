FROM python:3.12-slim-bookworm AS builder

ENV PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /build
COPY pyproject.toml ./
COPY app ./app
RUN python -m pip install --prefix=/install ".[asr,postgres]"

FROM python:3.12-slim-bookworm AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    HOME=/home/voxflow \
    HF_HOME=/var/cache/huggingface \
    HUGGINGFACE_HUB_CACHE=/var/cache/huggingface/hub \
    HF_HUB_DISABLE_TELEMETRY=1 \
    TORCH_HOME=/var/cache/torch

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates ffmpeg gosu libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system voxflow \
    && useradd --system --gid voxflow --create-home --home-dir /home/voxflow voxflow \
    && mkdir -p /app /var/cache/huggingface /var/cache/torch \
    && chown -R voxflow:voxflow /app /home/voxflow /var/cache/huggingface /var/cache/torch

COPY --from=builder /install /usr/local
WORKDIR /app
COPY --chown=voxflow:voxflow alembic.ini ./alembic.ini
COPY --chown=voxflow:voxflow migrations ./migrations
COPY --chmod=755 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=240s --retries=8 \
  CMD python -c "import os, urllib.request; port = os.getenv('PORT', '8000'); urllib.request.urlopen(f'http://127.0.0.1:{port}/api/health', timeout=3)"

CMD ["sh", "-c", "alembic -c /app/alembic.ini upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers ${WEB_CONCURRENCY:-1}"]
