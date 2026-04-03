# Filesystem Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Postgres-backed FastAPI backend with a file-based one that stores patterns as JSON files under a mounted `/data/patterns` directory, with paths like `practice/triplets/my-groove.json` forming the folder hierarchy.

**Architecture:** Each pattern is a JSON file on disk. The path (relative to `/data/patterns`, without `.json`) is the pattern's identity. FastAPI walks the directory to list patterns, reads/writes individual files for CRUD, and handles moves by renaming files. No database, no SQLAlchemy. docker-compose drops the `db` service and mounts a host volume for patterns.

**Tech Stack:** FastAPI, Python pathlib, pydantic, uv, Docker.

---

## File Map

**Backend — replace:**
- `backend/app/main.py` — new file-based API, drop all DB code
- `backend/app/schemas.py` — simplify: drop DB-specific fields, add `path` field
- `backend/app/config.py` — replace DATABASE_URL with PATTERNS_DIR
- `backend/app/models.py` — delete (no ORM needed)
- `backend/app/db.py` — delete (no DB needed)
- `backend/pyproject.toml` — remove sqlalchemy and psycopg deps

**Infrastructure:**
- `docker-compose.yml` — drop db service, add patterns volume mount to backend

---

### Task 1: Simplify backend dependencies and config

**Files:**
- Modify: `backend/pyproject.toml`
- Modify: `backend/app/config.py`
- Delete: `backend/app/models.py`, `backend/app/db.py`

- [ ] **Step 1: Remove DB dependencies from pyproject.toml**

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

- [ ] **Step 2: Replace config.py with PATTERNS_DIR setting**

Replace `backend/app/config.py` with:

```python
import os
from pathlib import Path


class Settings:
    patterns_dir: Path = Path(os.getenv("PATTERNS_DIR", "/data/patterns"))


settings = Settings()
```

- [ ] **Step 3: Delete models.py and db.py**

```bash
rm "/Users/vlado/Documents/dev/drum practice/backend/app/models.py" \
   "/Users/vlado/Documents/dev/drum practice/backend/app/db.py"
```

- [ ] **Step 4: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add -A && git commit -m "chore: remove DB deps, replace config with PATTERNS_DIR"
```

---

### Task 2: New schemas

**Files:**
- Modify: `backend/app/schemas.py`

- [ ] **Step 1: Replace schemas.py with file-based pattern schema**

Replace `backend/app/schemas.py` with:

```python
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
    """The pattern content stored in each JSON file."""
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
    """Pattern as returned by the API — includes its path."""
    path: str  # e.g. "practice/triplets/my-groove"


class PatternMove(BaseModel):
    new_path: str = Field(min_length=1, max_length=500)
```

- [ ] **Step 2: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add backend/app/schemas.py && git commit -m "feat: new file-based pattern schemas with path field"
```

---

### Task 3: New file-based main.py

**Files:**
- Modify: `backend/app/main.py`

- [ ] **Step 1: Replace main.py with file-based API**

Replace `backend/app/main.py` with:

```python
import json
from pathlib import Path

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .schemas import PatternData, PatternMove, PatternRead


app = FastAPI(title="Drum Practice API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def pattern_path(path: str) -> Path:
    """Resolve a pattern path string to an absolute file path, rejecting traversal."""
    resolved = (settings.patterns_dir / f"{path}.json").resolve()
    if not str(resolved).startswith(str(settings.patterns_dir.resolve())):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid path")
    return resolved


def read_pattern_file(file: Path, base: Path) -> PatternRead:
    data = json.loads(file.read_text())
    rel = file.relative_to(base).with_suffix("")
    return PatternRead(path=str(rel), **data)


@app.get("/health")
def healthcheck() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/patterns", response_model=list[PatternRead])
def list_patterns() -> list[PatternRead]:
    base = settings.patterns_dir
    base.mkdir(parents=True, exist_ok=True)
    results = []
    for file in sorted(base.rglob("*.json")):
        try:
            results.append(read_pattern_file(file, base))
        except Exception:
            pass  # skip malformed files
    return results


@app.get("/api/patterns/{path:path}", response_model=PatternRead)
def get_pattern(path: str) -> PatternRead:
    file = pattern_path(path)
    if not file.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    return read_pattern_file(file, settings.patterns_dir)


@app.post("/api/patterns/{path:path}", response_model=PatternRead, status_code=status.HTTP_201_CREATED)
def create_pattern(path: str, payload: PatternData) -> PatternRead:
    file = pattern_path(path)
    if file.exists():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Pattern already exists at this path")
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(payload.model_dump_json(indent=2))
    return PatternRead(path=path, **payload.model_dump())


@app.put("/api/patterns/{path:path}", response_model=PatternRead)
def update_pattern(path: str, payload: PatternData) -> PatternRead:
    file = pattern_path(path)
    if not file.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    file.write_text(payload.model_dump_json(indent=2))
    return PatternRead(path=path, **payload.model_dump())


@app.delete("/api/patterns/{path:path}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pattern(path: str) -> None:
    file = pattern_path(path)
    if not file.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    file.unlink()
    # Remove empty parent dirs up to patterns_dir
    parent = file.parent
    base = settings.patterns_dir.resolve()
    while parent.resolve() != base and parent.resolve().is_relative_to(base):
        if not any(parent.iterdir()):
            parent.rmdir()
            parent = parent.parent
        else:
            break


@app.post("/api/patterns/{path:path}/move", response_model=PatternRead)
def move_pattern(path: str, payload: PatternMove) -> PatternRead:
    src = pattern_path(path)
    dst = pattern_path(payload.new_path)
    if not src.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    if dst.exists():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A pattern already exists at the target path")
    dst.parent.mkdir(parents=True, exist_ok=True)
    src.rename(dst)
    # Clean up empty dirs
    parent = src.parent
    base = settings.patterns_dir.resolve()
    while parent.resolve() != base and parent.resolve().is_relative_to(base):
        if not any(parent.iterdir()):
            parent.rmdir()
            parent = parent.parent
        else:
            break
    data = json.loads(dst.read_text())
    return PatternRead(path=payload.new_path, **data)
```

- [ ] **Step 2: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add backend/app/main.py && git commit -m "feat: file-based pattern CRUD API"
```

---

### Task 4: Update docker-compose and rebuild

**Files:**
- Modify: `docker-compose.yml`

- [ ] **Step 1: Replace docker-compose.yml — drop db, add patterns volume**

Replace `docker-compose.yml` with:

```yaml
services:
  backend:
    build:
      context: ./backend
    environment:
      PATTERNS_DIR: /data/patterns
    volumes:
      - patterns_data:/data/patterns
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

Expected: only `backend` and `frontend` containers start (no `db`).

- [ ] **Step 3: Smoke test the API**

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

# Get it back
curl -s http://127.0.0.1:8000/api/patterns/practice/test-groove

# Move it
curl -s -X POST "http://127.0.0.1:8000/api/patterns/practice/test-groove/move" \
  -H "Content-Type: application/json" \
  -d '{"new_path": "practice/grooves/test-groove"}'

# List — should show new path
curl -s http://127.0.0.1:8000/api/patterns

# Delete
curl -s -X DELETE "http://127.0.0.1:8000/api/patterns/practice/grooves/test-groove"

# List — should be empty again
curl -s http://127.0.0.1:8000/api/patterns
```

Expected: all return correct JSON, delete returns 204, final list returns `[]`.

- [ ] **Step 4: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add docker-compose.yml && git commit -m "chore: drop postgres, mount patterns volume in docker-compose"
```
