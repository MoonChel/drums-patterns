# SQLite Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Postgres-backed FastAPI backend with a SQLite-based one that stores patterns as JSON in a single `patterns.db` file, identified by a path string like `practice/triplets/my-groove` that encodes the folder hierarchy.

**Architecture:** One SQLite table: `patterns(path TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TIMESTAMP)`. FastAPI uses Python's built-in `sqlite3` module — no ORM, no migrations beyond `CREATE TABLE IF NOT EXISTS`. The db file lives at `/data/patterns.db` in the container, mounted from a host volume so it survives rebuilds and can be dumped with `sqlite3 patterns.db .dump`. docker-compose drops the `db` service entirely.

**Tech Stack:** FastAPI, Python sqlite3 (stdlib), pydantic, uv, Docker.

---

## File Map

- `backend/app/main.py` — replace with SQLite-based API
- `backend/app/schemas.py` — simplify: drop DB-specific validators cruft, add `path` and `updated_at` to read schema
- `backend/app/config.py` — replace DATABASE_URL with DB_PATH
- `backend/app/db.py` — replace with sqlite3 connection helper
- `backend/app/models.py` — delete (no ORM)
- `backend/pyproject.toml` — remove sqlalchemy and psycopg
- `docker-compose.yml` — drop db service, add `/data` volume mount to backend

---

### Task 1: Simplify deps, config, delete ORM files

**Files:**
- Modify: `backend/pyproject.toml`
- Modify: `backend/app/config.py`
- Modify: `backend/app/db.py`
- Delete: `backend/app/models.py`

- [ ] **Step 1: Strip DB deps from pyproject.toml**

Replace `backend/pyproject.toml` with:

```toml
[project]
name = "drum-practice-backend"
version = "0.1.0"
description = "FastAPI backend for the drum practice sequencer"
requires-python = ">=3.12"
dependencies = [
    "fastapi==0.116.1",
    "uvicorn==0.35.0",
]

[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[tool.uv]
package = false
```

- [ ] **Step 2: Replace config.py**

Replace `backend/app/config.py` with:

```python
import os
from pathlib import Path


class Settings:
    db_path: Path = Path(os.getenv("DB_PATH", "/data/patterns.db"))


settings = Settings()
```

- [ ] **Step 3: Replace db.py with sqlite3 connection helper**

Replace `backend/app/db.py` with:

```python
import sqlite3
from collections.abc import Generator

from .config import settings


def get_db() -> Generator[sqlite3.Connection, None, None]:
    settings.db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(settings.db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    try:
        yield conn
    finally:
        conn.close()


def init_db() -> None:
    settings.db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(settings.db_path))
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS patterns (
            path TEXT PRIMARY KEY,
            data TEXT NOT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    conn.close()
```

- [ ] **Step 4: Delete models.py**

```bash
rm "/Users/vlado/Documents/dev/drum practice/backend/app/models.py"
```

- [ ] **Step 5: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add -A && git commit -m "chore: drop postgres/sqlalchemy, add sqlite3 config and db helper"
```

---

### Task 2: New schemas

**Files:**
- Modify: `backend/app/schemas.py`

- [ ] **Step 1: Replace schemas.py**

Replace `backend/app/schemas.py` with:

```python
from datetime import datetime

from pydantic import BaseModel, Field, model_validator


TRACK_IDS = ("kick", "snare", "hihat", "tomHigh", "tomMid", "tomLow", "crash", "ride")
VALID_CELL_VALUES = {0, 1, 2}
VALID_SUBDIVISIONS = {1, 2, 3, 4, 6, 8}
VALID_TIME_SIGNATURES = {
    (2, 4),
    (3, 4),
    (4, 4),
    (5, 4),
    (6, 8),
    (7, 8),
    (12, 8),
}


class PatternData(BaseModel):
    """Pattern content — validated on write, stored as JSON."""
    name: str = Field(min_length=1, max_length=120)
    bpm: int = Field(ge=40, le=200)
    steps: int = Field(ge=1, le=256)
    beats_per_bar: int = Field(default=4, ge=1, le=12)
    beat_unit: int = Field(default=4, ge=1, le=16)
    beat_subdivisions: list[int] | None = None
    tracks: dict[str, list[int]]

    @model_validator(mode="after")
    def validate_tracks(self) -> "PatternData":
        if (self.beats_per_bar, self.beat_unit) not in VALID_TIME_SIGNATURES:
            raise ValueError("unsupported time signature")

        if self.beat_subdivisions and len(self.beat_subdivisions) == self.beats_per_bar:
            normalized_subdivisions = self.beat_subdivisions
        elif self.steps % self.beats_per_bar == 0 and (self.steps // self.beats_per_bar) in VALID_SUBDIVISIONS:
            normalized_subdivisions = [self.steps // self.beats_per_bar] * self.beats_per_bar
        else:
            raise ValueError("beat_subdivisions must match beats_per_bar and sum to steps")

        if any(value not in VALID_SUBDIVISIONS for value in normalized_subdivisions):
            raise ValueError("unsupported beat subdivision")

        if sum(normalized_subdivisions) != self.steps:
            raise ValueError("beat_subdivisions must sum to steps")

        normalized_tracks = dict(self.tracks)
        for track_id in TRACK_IDS:
            normalized_tracks.setdefault(track_id, [0] * self.steps)

        for track_id in TRACK_IDS:
            cells = normalized_tracks[track_id]
            if len(cells) != self.steps:
                raise ValueError(f"{track_id} must have exactly {self.steps} steps")
            if any(cell not in VALID_CELL_VALUES for cell in cells):
                raise ValueError(f"{track_id} cells must use only 0, 1, or 2")

        self.beat_subdivisions = normalized_subdivisions
        self.tracks = {track_id: normalized_tracks[track_id] for track_id in TRACK_IDS}
        return self


class PatternRead(PatternData):
    """Pattern as returned by the API — includes path and updated_at."""
    path: str
    updated_at: datetime


class PatternMove(BaseModel):
    new_path: str = Field(min_length=1, max_length=500)
```

- [ ] **Step 2: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add backend/app/schemas.py && git commit -m "feat: sqlite-based pattern schemas with path and updated_at"
```

---

### Task 3: New main.py with SQLite CRUD

**Files:**
- Modify: `backend/app/main.py`

- [ ] **Step 1: Replace main.py**

Replace `backend/app/main.py` with:

```python
import json
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware

from .db import get_db, init_db
from .schemas import PatternData, PatternMove, PatternRead


def _validate_path(path: str) -> str:
    """Reject empty segments and traversal attempts."""
    parts = path.strip("/").split("/")
    if not parts or any(p in ("", ".", "..") for p in parts):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid path")
    return "/".join(parts)


def _row_to_pattern(row: sqlite3.Row) -> PatternRead:
    data = json.loads(row["data"])
    return PatternRead(path=row["path"], updated_at=row["updated_at"], **data)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="Drum Practice API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def healthcheck() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/patterns", response_model=list[PatternRead])
def list_patterns(db: sqlite3.Connection = Depends(get_db)) -> list[PatternRead]:
    rows = db.execute("SELECT path, data, updated_at FROM patterns ORDER BY path").fetchall()
    return [_row_to_pattern(r) for r in rows]


@app.get("/api/patterns/{path:path}", response_model=PatternRead)
def get_pattern(path: str, db: sqlite3.Connection = Depends(get_db)) -> PatternRead:
    path = _validate_path(path)
    row = db.execute("SELECT path, data, updated_at FROM patterns WHERE path = ?", (path,)).fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    return _row_to_pattern(row)


@app.post("/api/patterns/{path:path}", response_model=PatternRead, status_code=status.HTTP_201_CREATED)
def create_pattern(path: str, payload: PatternData, db: sqlite3.Connection = Depends(get_db)) -> PatternRead:
    path = _validate_path(path)
    existing = db.execute("SELECT 1 FROM patterns WHERE path = ?", (path,)).fetchone()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Pattern already exists at this path")
    now = datetime.now(timezone.utc).isoformat()
    db.execute(
        "INSERT INTO patterns (path, data, updated_at) VALUES (?, ?, ?)",
        (path, payload.model_dump_json(), now),
    )
    db.commit()
    return PatternRead(path=path, updated_at=now, **payload.model_dump())


@app.put("/api/patterns/{path:path}", response_model=PatternRead)
def update_pattern(path: str, payload: PatternData, db: sqlite3.Connection = Depends(get_db)) -> PatternRead:
    path = _validate_path(path)
    existing = db.execute("SELECT 1 FROM patterns WHERE path = ?", (path,)).fetchone()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    now = datetime.now(timezone.utc).isoformat()
    db.execute(
        "UPDATE patterns SET data = ?, updated_at = ? WHERE path = ?",
        (payload.model_dump_json(), now, path),
    )
    db.commit()
    return PatternRead(path=path, updated_at=now, **payload.model_dump())


@app.delete("/api/patterns/{path:path}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pattern(path: str, db: sqlite3.Connection = Depends(get_db)) -> None:
    path = _validate_path(path)
    existing = db.execute("SELECT 1 FROM patterns WHERE path = ?", (path,)).fetchone()
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    db.execute("DELETE FROM patterns WHERE path = ?", (path,))
    db.commit()


@app.post("/api/patterns/{path:path}/move", response_model=PatternRead)
def move_pattern(path: str, payload: PatternMove, db: sqlite3.Connection = Depends(get_db)) -> PatternRead:
    path = _validate_path(path)
    new_path = _validate_path(payload.new_path)
    row = db.execute("SELECT path, data, updated_at FROM patterns WHERE path = ?", (path,)).fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    conflict = db.execute("SELECT 1 FROM patterns WHERE path = ?", (new_path,)).fetchone()
    if conflict:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A pattern already exists at the target path")
    now = datetime.now(timezone.utc).isoformat()
    db.execute(
        "UPDATE patterns SET path = ?, updated_at = ? WHERE path = ?",
        (new_path, now, path),
    )
    db.commit()
    data = json.loads(row["data"])
    return PatternRead(path=new_path, updated_at=now, **data)
```

- [ ] **Step 2: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add backend/app/main.py && git commit -m "feat: SQLite-based pattern CRUD with path hierarchy"
```

---

### Task 4: Update docker-compose and verify

**Files:**
- Modify: `docker-compose.yml`

- [ ] **Step 1: Replace docker-compose.yml**

Replace `docker-compose.yml` with:

```yaml
services:
  backend:
    build:
      context: ./backend
    environment:
      DB_PATH: /data/patterns.db
    volumes:
      - patterns_data:/data
    ports:
      - "8000:8000"

  frontend:
    build:
      context: ./frontend
    depends_on:
      - backend
    ports:
      - "8080:80"

volumes:
  patterns_data:
```

- [ ] **Step 2: Rebuild and start**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && docker compose down && docker compose build backend && docker compose up -d
```

Expected: only `backend` and `frontend` start, no `db` container.

- [ ] **Step 3: Smoke test**

```bash
# Health
curl -s http://127.0.0.1:8000/health

# List (empty)
curl -s http://127.0.0.1:8000/api/patterns

# Create
curl -s -X POST "http://127.0.0.1:8000/api/patterns/practice/test-groove" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test Groove",
    "bpm": 80,
    "steps": 16,
    "beats_per_bar": 4,
    "beat_unit": 4,
    "beat_subdivisions": [4,4,4,4],
    "tracks": {
      "kick":    [1,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0],
      "snare":   [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
      "hihat":   [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],
      "tomHigh": [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
      "tomMid":  [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
      "tomLow":  [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
      "crash":   [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
      "ride":    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]
    }
  }'

# Get
curl -s http://127.0.0.1:8000/api/patterns/practice/test-groove

# Move
curl -s -X POST "http://127.0.0.1:8000/api/patterns/practice/test-groove/move" \
  -H "Content-Type: application/json" \
  -d '{"new_path": "practice/grooves/test-groove"}'

# List — should show new path
curl -s http://127.0.0.1:8000/api/patterns

# Delete
curl -s -X DELETE "http://127.0.0.1:8000/api/patterns/practice/grooves/test-groove"

# List — empty again
curl -s http://127.0.0.1:8000/api/patterns
```

Expected: health returns `{"status":"ok"}`, create returns pattern with path and updated_at, move returns updated path, final list returns `[]`.

- [ ] **Step 4: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add docker-compose.yml && git commit -m "chore: drop postgres, mount SQLite data volume"
```
