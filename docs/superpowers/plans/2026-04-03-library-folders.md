# Library Folders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add drag-and-drop folder grouping to the pattern library, with inline renaming of folders and patterns, all persisted to the database.

**Architecture:** A new `folders` table stores named groups with a position order; patterns get a nullable `folder_id` FK. The backend gains CRUD endpoints for folders and a PATCH endpoint to move a pattern into/out of a folder. The frontend PatternLibrary component gains folder UI with HTML5 drag-and-drop, inline rename via contenteditable inputs, and a "New Folder" button. The outer layout gets slightly wider.

**Tech Stack:** Python/FastAPI/SQLAlchemy (backend), Vue 3 Composition API (frontend), HTML5 Drag and Drop API, no new dependencies.

---

## File Map

**Backend — create:**
- `backend/app/models.py` — add `Folder` model, add `folder_id` FK to `Pattern`
- `backend/app/schemas.py` — add `FolderCreate`, `FolderUpdate`, `FolderRead`; add `folder_id` to `PatternRead`
- `backend/app/main.py` — add folder CRUD endpoints + `PATCH /api/patterns/{id}/folder`

**Frontend — modify:**
- `frontend/src/lib/api.js` — add folder API calls + `patchPatternFolder`, `patchPatternName`
- `frontend/src/components/PatternLibrary.vue` — full rewrite with folders, drag-and-drop, inline rename
- `frontend/src/App.vue` — widen layout, pass new props/events, handle new API calls

---

### Task 1: Backend — Folder model and Pattern FK

**Files:**
- Modify: `backend/app/models.py`
- Modify: `backend/app/main.py` (migration ALTER TABLE)

- [ ] **Step 1: Add Folder model and folder_id FK to Pattern in models.py**

Replace the contents of `backend/app/models.py` with:

```python
from datetime import datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


class Folder(Base):
    __tablename__ = "folders"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    patterns: Mapped[list["Pattern"]] = relationship("Pattern", back_populates="folder")


class Pattern(Base):
    __tablename__ = "patterns"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    bpm: Mapped[int] = mapped_column(Integer, nullable=False)
    steps: Mapped[int] = mapped_column(Integer, nullable=False)
    beats_per_bar: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    beat_unit: Mapped[int] = mapped_column(Integer, nullable=False, default=4)
    beat_subdivisions: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    tracks: Mapped[dict] = mapped_column(JSON, nullable=False)
    folder_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("folders.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    folder: Mapped["Folder | None"] = relationship("Folder", back_populates="patterns")
```

- [ ] **Step 2: Add migration for folders table and folder_id column in main.py lifespan**

In `backend/app/main.py`, update the lifespan function to also create the folders table and add the column:

```python
@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE patterns ADD COLUMN IF NOT EXISTS beats_per_bar INTEGER NOT NULL DEFAULT 4"))
        connection.execute(text("ALTER TABLE patterns ADD COLUMN IF NOT EXISTS beat_unit INTEGER NOT NULL DEFAULT 4"))
        connection.execute(text("ALTER TABLE patterns ADD COLUMN IF NOT EXISTS beat_subdivisions JSON NOT NULL DEFAULT '[4,4,4,4]'"))
        connection.execute(text("""
            CREATE TABLE IF NOT EXISTS folders (
                id SERIAL PRIMARY KEY,
                name VARCHAR(120) NOT NULL,
                position INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """))
        connection.execute(text("ALTER TABLE patterns ADD COLUMN IF NOT EXISTS folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL"))
    yield
```

- [ ] **Step 3: Restart backend and verify no errors**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && docker compose restart backend && sleep 3 && docker compose logs backend --tail=20
```

Expected: backend starts without errors, `GET /health` returns 200.

- [ ] **Step 4: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add backend/app/models.py backend/app/main.py && git commit -m "feat: add Folder model and folder_id FK to Pattern"
```

---

### Task 2: Backend — Folder and Pattern schemas

**Files:**
- Modify: `backend/app/schemas.py`

- [ ] **Step 1: Add folder schemas and folder_id to PatternRead**

Replace `backend/app/schemas.py` with:

```python
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator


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


class PatternBase(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    bpm: int = Field(ge=40, le=200)
    steps: int = Field(ge=1, le=256)
    beats_per_bar: int = Field(default=4, ge=1, le=12)
    beat_unit: int = Field(default=4, ge=1, le=16)
    beat_subdivisions: list[int] | None = None
    tracks: dict[str, list[int]]

    @model_validator(mode="after")
    def validate_tracks(self) -> "PatternBase":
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
        legacy_tom = normalized_tracks.get("tom")
        if "tomMid" not in normalized_tracks and isinstance(legacy_tom, list):
            normalized_tracks["tomMid"] = legacy_tom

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


class PatternCreate(PatternBase):
    pass


class PatternUpdate(PatternBase):
    pass


class PatternNameUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class PatternFolderUpdate(BaseModel):
    folder_id: int | None


class PatternRead(PatternBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    folder_id: int | None = None
    created_at: datetime
    updated_at: datetime


class FolderBase(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class FolderCreate(FolderBase):
    pass


class FolderUpdate(FolderBase):
    pass


class FolderRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    position: int
    created_at: datetime
```

- [ ] **Step 2: Restart backend and verify no import errors**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && docker compose restart backend && sleep 3 && docker compose logs backend --tail=10
```

Expected: starts cleanly.

- [ ] **Step 3: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add backend/app/schemas.py && git commit -m "feat: add folder schemas and PatternNameUpdate/PatternFolderUpdate"
```

---

### Task 3: Backend — Folder and patch endpoints

**Files:**
- Modify: `backend/app/main.py`

- [ ] **Step 1: Add imports and all new endpoints to main.py**

Add `FolderCreate, FolderRead, FolderUpdate, PatternFolderUpdate, PatternNameUpdate` to the schemas import line, and `Folder` to the models import. Then add these endpoints after the existing pattern endpoints:

```python
from .models import Folder, Pattern
from .schemas import FolderCreate, FolderRead, FolderUpdate, PatternCreate, PatternFolderUpdate, PatternNameUpdate, PatternRead, PatternUpdate
```

Add endpoints:

```python
@app.patch("/api/patterns/{pattern_id}/name", response_model=PatternRead)
def patch_pattern_name(pattern_id: int, payload: PatternNameUpdate, db: Session = Depends(get_db)) -> Pattern:
    pattern = db.get(Pattern, pattern_id)
    if not pattern:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    pattern.name = payload.name
    db.add(pattern)
    db.commit()
    db.refresh(pattern)
    return pattern


@app.patch("/api/patterns/{pattern_id}/folder", response_model=PatternRead)
def patch_pattern_folder(pattern_id: int, payload: PatternFolderUpdate, db: Session = Depends(get_db)) -> Pattern:
    pattern = db.get(Pattern, pattern_id)
    if not pattern:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pattern not found")
    if payload.folder_id is not None and not db.get(Folder, payload.folder_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Folder not found")
    pattern.folder_id = payload.folder_id
    db.add(pattern)
    db.commit()
    db.refresh(pattern)
    return pattern


@app.get("/api/folders", response_model=list[FolderRead])
def list_folders(db: Session = Depends(get_db)) -> list[Folder]:
    result = db.execute(select(Folder).order_by(Folder.position, Folder.id))
    return list(result.scalars())


@app.post("/api/folders", response_model=FolderRead, status_code=status.HTTP_201_CREATED)
def create_folder(payload: FolderCreate, db: Session = Depends(get_db)) -> Folder:
    max_pos = db.execute(select(func.max(Folder.position))).scalar() or 0
    folder = Folder(name=payload.name, position=max_pos + 1)
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return folder


@app.put("/api/folders/{folder_id}", response_model=FolderRead)
def update_folder(folder_id: int, payload: FolderUpdate, db: Session = Depends(get_db)) -> Folder:
    folder = db.get(Folder, folder_id)
    if not folder:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Folder not found")
    folder.name = payload.name
    db.add(folder)
    db.commit()
    db.refresh(folder)
    return folder


@app.delete("/api/folders/{folder_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_folder(folder_id: int, db: Session = Depends(get_db)) -> None:
    folder = db.get(Folder, folder_id)
    if not folder:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Folder not found")
    # patterns.folder_id set to NULL by DB ON DELETE SET NULL
    db.delete(folder)
    db.commit()
```

Also add `func` to the sqlalchemy import:
```python
from sqlalchemy import func, select, text
```

- [ ] **Step 2: Restart backend and smoke-test endpoints**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && docker compose restart backend && sleep 3 && curl -s http://127.0.0.1:8000/api/folders && echo && curl -s -X POST http://127.0.0.1:8000/api/folders -H "Content-Type: application/json" -d '{"name":"Test Folder"}' && echo
```

Expected: first curl returns `[]`, second returns a folder JSON object with id, name, position.

- [ ] **Step 3: Verify pattern move endpoint**

```bash
FOLDER_ID=$(curl -s http://127.0.0.1:8000/api/folders | python3 -c "import sys,json; print(json.load(sys.stdin)[0]['id'])") && curl -s -X PATCH "http://127.0.0.1:8000/api/patterns/1/folder" -H "Content-Type: application/json" -d "{\"folder_id\": $FOLDER_ID}" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('folder_id'), d.get('name'))"
```

Expected: prints the folder id and pattern name.

- [ ] **Step 4: Clean up test folder**

```bash
FOLDER_ID=$(curl -s http://127.0.0.1:8000/api/folders | python3 -c "import sys,json; print(json.load(sys.stdin)[0]['id'])") && curl -s -X PATCH "http://127.0.0.1:8000/api/patterns/1/folder" -H "Content-Type: application/json" -d '{"folder_id": null}' && curl -s -X DELETE "http://127.0.0.1:8000/api/folders/$FOLDER_ID"
```

- [ ] **Step 5: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add backend/app/main.py && git commit -m "feat: add folder CRUD and pattern name/folder patch endpoints"
```

---

### Task 4: Frontend — API client additions

**Files:**
- Modify: `frontend/src/lib/api.js`

- [ ] **Step 1: Add folder and patch methods to api.js**

Replace `frontend/src/lib/api.js` with:

```js
const API_BASE = import.meta.env.VITE_API_BASE || '/api'

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  })

  if (!response.ok) {
    const fallback = `Request failed with status ${response.status}`
    let message = fallback

    try {
      const body = await response.json()
      message = body.detail || fallback
    } catch {
      message = fallback
    }

    throw new Error(message)
  }

  if (response.status === 204) {
    return null
  }

  return response.json()
}

export const api = {
  listPatterns() {
    return request('/patterns')
  },
  getPattern(id) {
    return request(`/patterns/${id}`)
  },
  createPattern(payload) {
    return request('/patterns', { method: 'POST', body: JSON.stringify(payload) })
  },
  updatePattern(id, payload) {
    return request(`/patterns/${id}`, { method: 'PUT', body: JSON.stringify(payload) })
  },
  deletePattern(id) {
    return request(`/patterns/${id}`, { method: 'DELETE' })
  },
  patchPatternName(id, name) {
    return request(`/patterns/${id}/name`, { method: 'PATCH', body: JSON.stringify({ name }) })
  },
  patchPatternFolder(id, folderId) {
    return request(`/patterns/${id}/folder`, { method: 'PATCH', body: JSON.stringify({ folder_id: folderId }) })
  },
  listFolders() {
    return request('/folders')
  },
  createFolder(name) {
    return request('/folders', { method: 'POST', body: JSON.stringify({ name }) })
  },
  updateFolder(id, name) {
    return request(`/folders/${id}`, { method: 'PUT', body: JSON.stringify({ name }) })
  },
  deleteFolder(id) {
    return request(`/folders/${id}`, { method: 'DELETE' })
  },
}
```

- [ ] **Step 2: Build to verify no syntax errors**

```bash
cd "/Users/vlado/Documents/dev/drum practice/frontend" && bun run build
```

Expected: build succeeds.

- [ ] **Step 3: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add frontend/src/lib/api.js && git commit -m "feat: add folder and pattern patch API methods"
```

---

### Task 5: Frontend — PatternLibrary with folders, drag-and-drop, inline rename

**Files:**
- Modify: `frontend/src/components/PatternLibrary.vue`

- [ ] **Step 1: Replace PatternLibrary.vue with the full folder-aware implementation**

Replace the entire contents of `frontend/src/components/PatternLibrary.vue` with:

```vue
<script setup>
import { ref } from 'vue'

const props = defineProps({
  items: { type: Array, required: true },       // PatternRead[]
  folders: { type: Array, required: true },     // FolderRead[]
  loading: { type: Boolean, default: false },
  presets: { type: Array, required: true },
  selectedId: { type: Number, default: null },
})

const emit = defineEmits([
  'load',
  'delete',
  'load-preset',
  'create-folder',
  'rename-folder',
  'delete-folder',
  'move-pattern',    // (patternId, folderId | null)
  'rename-pattern',  // (patternId, newName)
])

const dragPatternId = ref(null)
const dragOverFolderId = ref(null)  // null = ungrouped zone

function onDragStart(patternId) {
  dragPatternId.value = patternId
}

function onDragOver(folderId, event) {
  event.preventDefault()
  dragOverFolderId.value = folderId
}

function onDragLeave() {
  dragOverFolderId.value = null
}

function onDrop(folderId) {
  if (dragPatternId.value !== null) {
    emit('move-pattern', dragPatternId.value, folderId)
  }
  dragPatternId.value = null
  dragOverFolderId.value = null
}

function ungroupedPatterns() {
  return props.items.filter((p) => !p.folder_id)
}

function patternsInFolder(folderId) {
  return props.items.filter((p) => p.folder_id === folderId)
}

// Inline rename — folders
const editingFolderId = ref(null)
const editingFolderName = ref('')

function startRenameFolder(folder) {
  editingFolderId.value = folder.id
  editingFolderName.value = folder.name
}

function commitRenameFolder(folder) {
  const trimmed = editingFolderName.value.trim()
  if (trimmed && trimmed !== folder.name) {
    emit('rename-folder', folder.id, trimmed)
  }
  editingFolderId.value = null
}

// Inline rename — patterns
const editingPatternId = ref(null)
const editingPatternName = ref('')

function startRenamePattern(pattern) {
  editingPatternId.value = pattern.id
  editingPatternName.value = pattern.name
}

function commitRenamePattern(pattern) {
  const trimmed = editingPatternName.value.trim()
  if (trimmed && trimmed !== pattern.name) {
    emit('rename-pattern', pattern.id, trimmed)
  }
  editingPatternId.value = null
}

// Collapsed folders
const collapsedFolders = ref(new Set())

function toggleFolder(folderId) {
  if (collapsedFolders.value.has(folderId)) {
    collapsedFolders.value.delete(folderId)
  } else {
    collapsedFolders.value.add(folderId)
  }
}
</script>

<template>
  <aside class="space-y-4 border border-black/10 bg-white p-4 shadow-panel">
    <!-- Library -->
    <section>
      <div class="mb-2 flex items-end justify-between gap-3 border-b border-black/10 pb-2">
        <h2 class="font-display text-lg">Library</h2>
        <p class="text-xs uppercase tracking-[0.18em] text-black/50">{{ loading ? 'Refreshing' : `${items.length} saved` }}</p>
      </div>

      <!-- Ungrouped drop zone -->
      <div
        class="space-y-1 rounded transition-colors"
        :class="dragOverFolderId === null && dragPatternId !== null ? 'bg-black/5 outline outline-1 outline-black/20' : ''"
        @dragover="onDragOver(null, $event)"
        @dragleave="onDragLeave"
        @drop="onDrop(null)"
      >
        <template v-if="ungroupedPatterns().length">
          <div
            v-for="item in ungroupedPatterns()"
            :key="item.id"
            class="border px-3 py-2 cursor-grab"
            :class="item.id === selectedId ? 'border-rust bg-orange-50' : 'border-black/10 bg-canvas/60'"
            draggable="true"
            @dragstart="onDragStart(item.id)"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0 flex-1">
                <input
                  v-if="editingPatternId === item.id"
                  v-model="editingPatternName"
                  class="w-full bg-transparent text-sm font-semibold outline-none border-b border-black/30"
                  @blur="commitRenamePattern(item)"
                  @keydown.enter="commitRenamePattern(item)"
                  @keydown.esc="editingPatternId = null"
                  @click.stop
                  autofocus
                />
                <p
                  v-else
                  class="truncate text-sm font-semibold cursor-text"
                  @dblclick="startRenamePattern(item)"
                >{{ item.name }}</p>
                <p class="text-xs text-black/60">{{ item.steps }} · {{ item.bpm }} BPM</p>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
                  title="Load pattern"
                  @click="emit('load', item.id)"
                >↺</button>
                <button
                  type="button"
                  class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-rust hover:text-white"
                  title="Delete pattern"
                  @click="emit('delete', item.id)"
                >×</button>
              </div>
            </div>
          </div>
        </template>
        <div v-else-if="!folders.length" class="border border-black/10 bg-canvas px-3 py-3 text-sm text-black/60">
          No saved patterns yet.
        </div>
        <div v-else class="px-2 py-1 text-xs text-black/35 italic">Ungrouped</div>
      </div>

      <!-- Folders -->
      <div class="mt-2 space-y-2">
        <div
          v-for="folder in folders"
          :key="folder.id"
          class="border border-black/15 rounded"
          :class="dragOverFolderId === folder.id ? 'bg-black/5 outline outline-1 outline-black/25' : 'bg-white'"
          @dragover="onDragOver(folder.id, $event)"
          @dragleave="onDragLeave"
          @drop="onDrop(folder.id)"
        >
          <!-- Folder header -->
          <div class="flex items-center gap-2 px-2 py-1.5 border-b border-black/10">
            <button
              type="button"
              class="text-black/40 hover:text-black text-xs w-4 shrink-0"
              @click="toggleFolder(folder.id)"
            >{{ collapsedFolders.has(folder.id) ? '▶' : '▼' }}</button>

            <input
              v-if="editingFolderId === folder.id"
              v-model="editingFolderName"
              class="flex-1 bg-transparent text-sm font-semibold outline-none border-b border-black/30 min-w-0"
              @blur="commitRenameFolder(folder)"
              @keydown.enter="commitRenameFolder(folder)"
              @keydown.esc="editingFolderId = null"
              autofocus
            />
            <span
              v-else
              class="flex-1 text-sm font-semibold truncate cursor-text"
              @dblclick="startRenameFolder(folder)"
            >{{ folder.name }}</span>

            <span class="text-xs text-black/40 shrink-0">{{ patternsInFolder(folder.id).length }}</span>
            <button
              type="button"
              class="flex h-6 w-6 items-center justify-center border border-black/15 bg-white text-sm hover:bg-rust hover:text-white shrink-0"
              title="Delete folder"
              @click="emit('delete-folder', folder.id)"
            >×</button>
          </div>

          <!-- Folder patterns -->
          <div v-if="!collapsedFolders.has(folder.id)" class="space-y-1 p-1">
            <div
              v-for="item in patternsInFolder(folder.id)"
              :key="item.id"
              class="border px-3 py-2 cursor-grab"
              :class="item.id === selectedId ? 'border-rust bg-orange-50' : 'border-black/10 bg-canvas/60'"
              draggable="true"
              @dragstart="onDragStart(item.id)"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <input
                    v-if="editingPatternId === item.id"
                    v-model="editingPatternName"
                    class="w-full bg-transparent text-sm font-semibold outline-none border-b border-black/30"
                    @blur="commitRenamePattern(item)"
                    @keydown.enter="commitRenamePattern(item)"
                    @keydown.esc="editingPatternId = null"
                    @click.stop
                    autofocus
                  />
                  <p
                    v-else
                    class="truncate text-sm font-semibold cursor-text"
                    @dblclick="startRenamePattern(item)"
                  >{{ item.name }}</p>
                  <p class="text-xs text-black/60">{{ item.steps }} · {{ item.bpm }} BPM</p>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
                    title="Load pattern"
                    @click="emit('load', item.id)"
                  >↺</button>
                  <button
                    type="button"
                    class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-rust hover:text-white"
                    title="Delete pattern"
                    @click="emit('delete', item.id)"
                  >×</button>
                </div>
              </div>
            </div>
            <div v-if="!patternsInFolder(folder.id).length" class="px-2 py-1 text-xs text-black/35 italic">
              Drop patterns here
            </div>
          </div>
        </div>
      </div>

      <!-- New Folder button -->
      <button
        type="button"
        class="mt-2 w-full border border-dashed border-black/20 px-3 py-1.5 text-xs text-black/50 hover:border-black/40 hover:text-black/70"
        @click="emit('create-folder')"
      >
        + New Folder
      </button>
    </section>

    <!-- Presets -->
    <section>
      <div class="mb-2 border-b border-black/10 pb-2">
        <h2 class="font-display text-lg">Presets</h2>
      </div>
      <div class="space-y-2">
        <div
          v-for="preset in presets"
          :key="preset.id"
          class="border border-black/10 bg-canvas/60 px-3 py-2"
        >
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold">{{ preset.name }}</p>
              <p class="text-xs text-black/60">{{ preset.steps }} · {{ preset.bpm }} BPM</p>
            </div>
            <button
              type="button"
              class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
              title="Load preset"
              @click="emit('load-preset', preset.id)"
            >↺</button>
          </div>
        </div>
      </div>
    </section>
  </aside>
</template>
```

- [ ] **Step 2: Build to verify no errors**

```bash
cd "/Users/vlado/Documents/dev/drum practice/frontend" && bun run build
```

Expected: build succeeds.

- [ ] **Step 3: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add frontend/src/components/PatternLibrary.vue && git commit -m "feat: PatternLibrary with folders, drag-and-drop, inline rename"
```

---

### Task 6: Frontend — App.vue wiring and layout width

**Files:**
- Modify: `frontend/src/App.vue`

- [ ] **Step 1: Widen the layout**

In `frontend/src/App.vue`, change the outer container class from `max-w-7xl` to `max-w-screen-2xl`, and the sidebar grid column from `260px` to `300px`:

```html
<!-- outer div: was max-w-7xl -->
<div class="mx-auto flex min-h-screen max-w-screen-2xl flex-col px-4 py-4 sm:px-6 lg:px-8">
```

```html
<!-- main grid: was 260px -->
<main class="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
```

- [ ] **Step 2: Add folders ref and refreshFolders to the script**

After `const patterns = ref([])`, add:

```js
const folders = ref([])
```

Add a `refreshFolders` function after `refreshLibrary`:

```js
async function refreshFolders() {
  try {
    folders.value = await api.listFolders()
  } catch (error) {
    statusMessage.value = error.message
  }
}
```

- [ ] **Step 3: Call refreshFolders in onMounted and after folder mutations**

In `onMounted`, add `await refreshFolders()` after `await refreshLibrary()`:

```js
onMounted(async () => {
  await refreshLibrary()
  await refreshFolders()
  window.addEventListener('keydown', handleKeydown)
})
```

- [ ] **Step 4: Add folder and pattern-patch event handlers**

Add these functions to the script:

```js
async function createFolder() {
  try {
    await api.createFolder('New Folder')
    await refreshFolders()
  } catch (error) {
    statusMessage.value = error.message
  }
}

async function renameFolder(id, name) {
  try {
    await api.updateFolder(id, name)
    await refreshFolders()
  } catch (error) {
    statusMessage.value = error.message
  }
}

async function deleteFolder(id) {
  try {
    await api.deleteFolder(id)
    await refreshFolders()
    await refreshLibrary()
  } catch (error) {
    statusMessage.value = error.message
  }
}

async function movePattern(patternId, folderId) {
  try {
    await api.patchPatternFolder(patternId, folderId)
    await refreshLibrary()
  } catch (error) {
    statusMessage.value = error.message
  }
}

async function renamePattern(patternId, name) {
  try {
    const updated = await api.patchPatternName(patternId, name)
    if (pattern.value.id === patternId) {
      pattern.value = { ...pattern.value, name: updated.name }
    }
    await refreshLibrary()
  } catch (error) {
    statusMessage.value = error.message
  }
}
```

- [ ] **Step 5: Update the PatternLibrary component usage in the template**

Replace the `<PatternLibrary ...>` block with:

```html
<PatternLibrary
  :items="patterns"
  :folders="folders"
  :loading="loadingLibrary"
  :presets="PRESETS"
  :selected-id="pattern.id"
  @load="loadPattern"
  @delete="deletePattern"
  @load-preset="loadPreset"
  @create-folder="createFolder"
  @rename-folder="renameFolder"
  @delete-folder="deleteFolder"
  @move-pattern="movePattern"
  @rename-pattern="renamePattern"
/>
```

- [ ] **Step 6: Build to verify no errors**

```bash
cd "/Users/vlado/Documents/dev/drum practice/frontend" && bun run build
```

Expected: build succeeds.

- [ ] **Step 7: Rebuild docker and smoke test**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && docker compose build frontend && docker compose up -d frontend
```

Then open http://127.0.0.1:8080 and verify:
- Library is slightly wider
- "New Folder" button appears at bottom of Library
- Clicking it creates a folder named "New Folder"
- Double-clicking folder name lets you rename it inline
- Dragging a pattern onto a folder moves it there
- Dragging a pattern back to the ungrouped zone removes it from the folder
- Double-clicking pattern name renames it inline
- Folder collapse/expand toggle works
- Deleting a folder leaves its patterns ungrouped

- [ ] **Step 8: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add frontend/src/App.vue && git commit -m "feat: wire folder events and widen layout in App.vue"
```
