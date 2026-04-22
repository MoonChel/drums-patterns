import json
import sqlite3
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastmcp import FastMCP

from .db import get_db, init_db
from .schemas import PatternData, PatternMove, PatternRead, LibraryResponse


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

# MCP server — mounted after all routes are defined (see bottom of file)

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


@app.get("/api/library", response_model=LibraryResponse)
def get_library(db: sqlite3.Connection = Depends(get_db)) -> LibraryResponse:
    pattern_rows = db.execute("SELECT path, data, updated_at FROM patterns ORDER BY path").fetchall()
    patterns = []
    for row in pattern_rows:
        try:
            patterns.append(_row_to_pattern(row))
        except Exception:
            pass
    folder_rows = db.execute("SELECT path FROM folders ORDER BY path").fetchall()
    folders = [row["path"] for row in folder_rows]
    favorite_rows = db.execute("SELECT path FROM favorites ORDER BY path").fetchall()
    favorites = [row["path"] for row in favorite_rows]
    return LibraryResponse(patterns=patterns, folders=folders, favorites=favorites)


@app.post("/api/favorites/{path:path}", status_code=status.HTTP_201_CREATED)
def add_favorite(path: str, db: sqlite3.Connection = Depends(get_db)) -> dict:
    path = _validate_path(path)
    db.execute("INSERT OR IGNORE INTO favorites (path) VALUES (?)", (path,))
    db.commit()
    return {"path": path}


@app.delete("/api/favorites/{path:path}", status_code=status.HTTP_204_NO_CONTENT)
def remove_favorite(path: str, db: sqlite3.Connection = Depends(get_db)) -> None:
    path = _validate_path(path)
    db.execute("DELETE FROM favorites WHERE path = ?", (path,))
    db.commit()


@app.post("/api/folders/{path:path}", status_code=status.HTTP_201_CREATED)
def create_folder(path: str, db: sqlite3.Connection = Depends(get_db)) -> dict:
    path = _validate_path(path)
    existing = db.execute("SELECT 1 FROM folders WHERE path = ?", (path,)).fetchone()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Folder already exists")
    db.execute("INSERT INTO folders (path) VALUES (?)", (path,))
    db.commit()
    return {"path": path}


@app.patch("/api/folders/{path:path}")
def rename_folder(path: str, body: PatternMove, db: sqlite3.Connection = Depends(get_db)) -> dict:
    old_path = _validate_path(path)
    new_path = _validate_path(body.new_path)
    if old_path == new_path:
        return {"path": new_path}
    # Rename all patterns under this folder
    rows = db.execute("SELECT path FROM patterns WHERE path LIKE ?", (f"{old_path}/%",)).fetchall()
    for row in rows:
        updated = new_path + row["path"][len(old_path):]
        db.execute("UPDATE patterns SET path = ? WHERE path = ?", (updated, row["path"]))
    # Rename all subfolders
    folder_rows = db.execute("SELECT path FROM folders WHERE path = ? OR path LIKE ?", (old_path, f"{old_path}/%")).fetchall()
    for row in folder_rows:
        updated = new_path + row["path"][len(old_path):]
        db.execute("UPDATE folders SET path = ? WHERE path = ?", (updated, row["path"]))
    db.commit()
    return {"path": new_path}


@app.delete("/api/folders/{path:path}", status_code=status.HTTP_204_NO_CONTENT)
def delete_folder(path: str, db: sqlite3.Connection = Depends(get_db)) -> None:
    path = _validate_path(path)
    # Also delete all patterns and subfolders under this path
    db.execute("DELETE FROM patterns WHERE path = ? OR path LIKE ?", (path, f"{path}/%"))
    db.execute("DELETE FROM folders WHERE path = ? OR path LIKE ?", (path, f"{path}/%"))
    db.commit()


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


# Mount MCP server — must be after all routes are defined
mcp = FastMCP.from_fastapi(app=app)
mcp_app = mcp.http_app(path="/mcp")
app.mount("/mcp", mcp_app)
