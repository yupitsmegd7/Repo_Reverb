FROM node:24-bookworm-slim AS node
FROM python:3.12-slim-bookworm
COPY --from=node /usr/local/bin/node /usr/local/bin/node
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg fonts-dejavu-core libstdc++6 ca-certificates \
    && ffmpeg -hide_banner -filters 2>/dev/null | grep -q flite \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /service
COPY api/requirements.txt api/
RUN pip install --no-cache-dir -r api/requirements.txt \
    && groupadd -g 10001 tour && useradd -u 10001 -g tour -m tour \
    && mkdir -p /var/lib/repo-tour && chown tour:tour /var/lib/repo-tour
COPY api/*.py api/*.mjs api/
COPY api/migrations/ api/migrations/
COPY renderer/*.py renderer/
COPY package.json ./
COPY src/types.ts src/
COPY src/analysis/*.ts src/analysis/
COPY public/media/sample.json public/media/
ENV STATE_DIR=/var/lib/repo-tour PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
USER tour
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
