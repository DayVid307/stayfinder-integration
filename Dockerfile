FROM node:22-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /srv
COPY backend/requirements.txt backend/
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/ backend/
COPY --from=frontend /frontend/dist frontend/dist
# A new volume mounted at /data gets this folder's owner, so the app can write to it.
RUN useradd --no-create-home app && mkdir /data && chown app /data
USER app
EXPOSE 3000 4000
CMD ["python", "backend/run.py"]
