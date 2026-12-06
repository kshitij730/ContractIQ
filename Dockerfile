FROM python:3.10-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=7860 \
    HF_HOME=/tmp/huggingface_cache \
    TORCH_HOME=/tmp/torch_cache

WORKDIR /app

RUN apt-get update && apt-get install -y \
    build-essential \
    libgl1 \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender1 \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1000 user && \
    mkdir -p /app/data/uploads /data && \
    chmod 777 /data && \
    chown -R user:user /app

USER user
ENV PATH="/home/user/.local/bin:${PATH}"

COPY --chown=user:user backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir --user -r requirements.txt

COPY --chown=user:user backend/app ./app
COPY --chown=user:user backend/main.py ./main.py
COPY --chown=user:user backend/static ./static

EXPOSE 7860
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-7860}"]
