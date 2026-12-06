# STAARWAARDD FastAPI backend container — no frontend hosting platform
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
# Live voice: the Guardian's mouth timing comes from the exact MP3 the user hears, aligned on this server by
# ffmpeg + Rhubarb Lip Sync (guardian_alignment_routes.local_alignment). Without both binaries every alignment
# request answers 503 and the face stays neutral while he speaks. Rhubarb is pinned by version and SHA-256.
ARG RHUBARB_VERSION=1.13.0
ARG RHUBARB_SHA256=bd260905e88d0bdadbd4d7b452cae3b78a880fe27d10d51586772f84aac69f71
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg curl unzip ca-certificates \
 && curl -fsSL -o /tmp/rhubarb.zip "https://github.com/DanielSWolf/rhubarb-lip-sync/releases/download/v${RHUBARB_VERSION}/Rhubarb-Lip-Sync-${RHUBARB_VERSION}-Linux.zip" \
 && echo "${RHUBARB_SHA256}  /tmp/rhubarb.zip" | sha256sum -c - \
 && unzip -q /tmp/rhubarb.zip -d /opt && mv "/opt/Rhubarb-Lip-Sync-${RHUBARB_VERSION}-Linux" /opt/rhubarb && rm /tmp/rhubarb.zip \
 && apt-get purge -y curl unzip && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
ENV GUARDIAN_RHUBARB_BINARY=/opt/rhubarb/rhubarb GUARDIAN_FFMPEG_BINARY=/usr/bin/ffmpeg
COPY backend/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r /app/requirements.txt
COPY backend/ /app/
RUN useradd --create-home --uid 10001 guardian && chown -R guardian:guardian /app
USER guardian
EXPOSE 10000
CMD ["sh", "-c", "exec uvicorn server:app --host 0.0.0.0 --port ${PORT:-10000}"]
