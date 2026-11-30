# One image for all demo apps. Build context = repo root (needs ./sdk and ./demo).
# Select the app with APP_DIR (sentiment-api | flaky-model | image-classifier) and PORT,
# or override the command (compose does this). The traffic service runs `python /app/demo/traffic.py`.
FROM python:3.11-slim
WORKDIR /app
COPY demo/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt
COPY sdk /app/sdk
COPY demo /app/demo
ENV APP_DIR=sentiment-api PORT=9001 PYTHONUNBUFFERED=1
CMD ["sh", "-c", "cd /app/demo/$APP_DIR && uvicorn app:app --host 0.0.0.0 --port $PORT"]
