from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from .db import Base, engine, get_db
from .models import Pattern
from .schemas import PatternCreate, PatternRead, PatternUpdate


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE patterns ADD COLUMN IF NOT EXISTS beats_per_bar INTEGER NOT NULL DEFAULT 4"))
        connection.execute(text("ALTER TABLE patterns ADD COLUMN IF NOT EXISTS beat_unit INTEGER NOT NULL DEFAULT 4"))
        connection.execute(text("ALTER TABLE patterns ADD COLUMN IF NOT EXISTS beat_subdivisions JSON NOT NULL DEFAULT '[4,4,4,4]'"))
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
def list_patterns(db: Session = Depends(get_db)) -> list[Pattern]:
    result = db.execute(select(Pattern).order_by(Pattern.updated_at.desc(), Pattern.id.desc()))
    return list(result.scalars())


@app.get("/api/patterns/{pattern_id}", response_model=PatternRead)
def get_pattern(pattern_id: int, db: Session = Depends(get_db)) -> Pattern:
    pattern = db.get(Pattern, pattern_id)
    if not pattern:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    return pattern


@app.post("/api/patterns", response_model=PatternRead, status_code=status.HTTP_201_CREATED)
def create_pattern(payload: PatternCreate, db: Session = Depends(get_db)) -> Pattern:
    pattern = Pattern(**payload.model_dump())
    db.add(pattern)
    db.commit()
    db.refresh(pattern)
    return pattern


@app.put("/api/patterns/{pattern_id}", response_model=PatternRead)
def update_pattern(pattern_id: int, payload: PatternUpdate, db: Session = Depends(get_db)) -> Pattern:
    pattern = db.get(Pattern, pattern_id)
    if not pattern:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")

    for field, value in payload.model_dump().items():
        setattr(pattern, field, value)

    db.add(pattern)
    db.commit()
    db.refresh(pattern)
    return pattern


@app.delete("/api/patterns/{pattern_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pattern(pattern_id: int, db: Session = Depends(get_db)) -> None:
    pattern = db.get(Pattern, pattern_id)
    if not pattern:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")

    db.delete(pattern)
    db.commit()
