# Drum Practice Sequencer

Full-stack drum practice step sequencer with:

- FastAPI backend
- Vue 3 + Vite frontend
- Tailwind CSS
- PostgreSQL persistence for saved patterns
- `uv` for Python dependency management
- `bun` for frontend dependency management and builds
- Docker Compose for local orchestration

## Run with Docker

```bash
cp .env.example .env
docker compose up --build
```

Open:

- App: `http://127.0.0.1:8080`
- API: `http://127.0.0.1:8000`

## Project Layout

- `backend/` FastAPI API and PostgreSQL models
- `frontend/` Vue + Tailwind sequencer app
- `docker-compose.yml` app orchestration

## Local Tooling

- Backend dependencies are declared in `backend/pyproject.toml` for `uv`
- Frontend dependencies are declared in `frontend/package.json` and locked with `frontend/bun.lock`

## API

- `GET /health`
- `GET /api/patterns`
- `GET /api/patterns/{id}`
- `POST /api/patterns`
- `PUT /api/patterns/{id}`
- `DELETE /api/patterns/{id}`

## Pattern Shape

```json
{
  "name": "Basic Rock Groove",
  "bpm": 72,
  "steps": 16,
  "tracks": {
    "kick": [2, 0, 0, 0, 0, 0, 1, 0, 2, 0, 0, 0, 0, 1, 0, 0],
    "snare": [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
    "hihat": [2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1],
    "tom": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  }
}
```
