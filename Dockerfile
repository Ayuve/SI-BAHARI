# Stage 1: Build Vite + React + TypeScript frontend
FROM node:22-bookworm-slim AS frontend-builder
WORKDIR /frontend
COPY frontend/package.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# Stage 2: Python 3.12 (Debian Bookworm) + FastAPI + GeoAI & SAR CV runtime
FROM python:3.12-slim-bookworm AS runtime

RUN apt-get update && apt-get install -y --no-install-recommends \
    libexpat1 \
    libgl1 \
    libgomp1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -m -u 1000 user

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PORT=7860

WORKDIR /home/user/app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && python -c "import rasterio, cv2, geopandas, sklearn, fastapi; print('Runtime libs OK')"

COPY --chown=user:user app/ ./app/
COPY --chown=user:user data/processed/ ./data/processed/
COPY --chown=user:user data/samples/ ./data/samples/
COPY --chown=user:user --from=frontend-builder /frontend/dist ./frontend/dist

RUN mkdir -p data/processed/cv_previews && chown -R user:user /home/user/app

USER user

EXPOSE 7860

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-7860}"]
