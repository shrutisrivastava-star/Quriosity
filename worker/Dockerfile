# syntax=docker/dockerfile:1

FROM python:3.13-slim AS runner
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/tmp \
    TMPDIR=/tmp
WORKDIR /app

COPY worker/requirements-runner.txt /tmp/requirements-runner.txt
RUN pip install --no-cache-dir -r /tmp/requirements-runner.txt && rm -f /tmp/requirements-runner.txt

COPY worker/__init__.py /app/worker/__init__.py
COPY worker/runner.py /app/worker/runner.py

RUN groupadd --gid 65532 quriosity && useradd --uid 65532 --gid 65532 --no-create-home --shell /sbin/nologin quriosity
USER 65532:65532
CMD ["python", "-I", "/app/worker/runner.py", "--block-network"]

FROM python:3.13-slim AS coordinator
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
WORKDIR /app

COPY worker/requirements.txt /tmp/worker-requirements.txt
COPY worker/requirements-runner.txt /tmp/worker-requirements-runner.txt
RUN sed 's/-r requirements-runner.txt/-r \/tmp\/worker-requirements-runner.txt/' /tmp/worker-requirements.txt > /tmp/all.txt \
    && pip install --no-cache-dir -r /tmp/all.txt \
    && rm -f /tmp/worker-requirements.txt /tmp/worker-requirements-runner.txt /tmp/all.txt

COPY backend/app /app/backend/app
COPY shared /app/shared
COPY worker /app/worker

CMD ["python", "-m", "worker.coordinator"]
