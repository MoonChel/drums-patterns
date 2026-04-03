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
    results = []
    for row in rows:
        try:
            results.append(_row_to_pattern(row))
        except Exception:
            pass
    return results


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
