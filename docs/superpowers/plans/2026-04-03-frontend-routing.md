# Frontend Routing & Library Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Vue Router with two pages — `/` (editor, full width) and `/library` (file-browser with nested folders) — plus an editable path breadcrumb in the editor header and a header nav linking between pages.

**Architecture:** Vue Router is added as a dependency. The app splits into two route components: `EditorPage.vue` (current App.vue logic, minus the library sidebar) and `LibraryPage.vue` (folder tree built from pattern paths, click to open in editor). The shared header lives in `App.vue` which becomes a thin shell with `<RouterView>`. Pattern path (e.g. `practice/triplets/my-groove`) replaces the old `id`-based identity everywhere. The API client is updated to use path-based endpoints matching the new backend.

**Prerequisites:** The SQLite backend plan (`2026-04-03-sqlite-backend.md`) must be completed first.

**Tech Stack:** Vue 3, Vue Router 4, Tailwind CSS, no other new dependencies.

---

## File Map

**Modify:**
- `frontend/package.json` — add vue-router
- `frontend/src/main.js` — mount router
- `frontend/src/App.vue` — thin shell: header nav + RouterView
- `frontend/src/lib/api.js` — path-based API methods
- `frontend/src/composables/useSequencer.js` — no change needed

**Create:**
- `frontend/src/router.js` — route definitions
- `frontend/src/pages/EditorPage.vue` — editor (current App.vue content, adapted)
- `frontend/src/pages/LibraryPage.vue` — library browser

**Delete:**
- `frontend/src/components/PatternLibrary.vue` — replaced by LibraryPage

---

### Task 1: Install Vue Router

**Files:**
- Modify: `frontend/package.json`
- Modify: `frontend/bun.lock` (auto-updated)

- [ ] **Step 1: Add vue-router**

```bash
cd "/Users/vlado/Documents/dev/drum practice/frontend" && bun add vue-router@4
```

Expected: `vue-router` appears in `package.json` dependencies.

- [ ] **Step 2: Verify build still works**

```bash
cd "/Users/vlado/Documents/dev/drum practice/frontend" && bun run build
```

Expected: build succeeds.

- [ ] **Step 3: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add frontend/package.json frontend/bun.lock && git commit -m "chore: add vue-router"
```

---

### Task 2: Update API client for path-based backend

**Files:**
- Modify: `frontend/src/lib/api.js`

- [ ] **Step 1: Replace api.js**

Replace `frontend/src/lib/api.js` with:

```js
const API_BASE = import.meta.env.VITE_API_BASE || '/api'

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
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

  if (response.status === 204) return null
  return response.json()
}

export const api = {
  listPatterns() {
    return request('/patterns')
  },
  getPattern(path) {
    return request(`/patterns/${path}`)
  },
  createPattern(path, payload) {
    return request(`/patterns/${path}`, { method: 'POST', body: JSON.stringify(payload) })
  },
  updatePattern(path, payload) {
    return request(`/patterns/${path}`, { method: 'PUT', body: JSON.stringify(payload) })
  },
  deletePattern(path) {
    return request(`/patterns/${path}`, { method: 'DELETE' })
  },
  movePattern(path, newPath) {
    return request(`/patterns/${path}/move`, { method: 'POST', body: JSON.stringify({ new_path: newPath }) })
  },
}
```

- [ ] **Step 2: Build to verify**

```bash
cd "/Users/vlado/Documents/dev/drum practice/frontend" && bun run build
```

- [ ] **Step 3: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add frontend/src/lib/api.js && git commit -m "feat: update API client for path-based SQLite backend"
```

---

### Task 3: Create router

**Files:**
- Create: `frontend/src/router.js`

- [ ] **Step 1: Create router.js**

Create `frontend/src/router.js` with:

```js
import { createRouter, createWebHistory } from 'vue-router'
import EditorPage from './pages/EditorPage.vue'
import LibraryPage from './pages/LibraryPage.vue'

export default createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: EditorPage },
    { path: '/library', component: LibraryPage },
    { path: '/library/:folder+', component: LibraryPage },
  ],
})
```

- [ ] **Step 2: Update main.js to use the router**

Replace `frontend/src/main.js` with:

```js
import { createApp } from 'vue'
import App from './App.vue'
import router from './router.js'
import './style.css'

createApp(App).use(router).mount('#app')
```

- [ ] **Step 3: Build to verify (will fail until pages exist — that's expected)**

```bash
cd "/Users/vlado/Documents/dev/drum practice/frontend" && bun run build 2>&1 | tail -5
```

Expected: fails with "Cannot find module './pages/EditorPage.vue'" — this is expected.

- [ ] **Step 4: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add frontend/src/router.js frontend/src/main.js && git commit -m "feat: add vue-router with editor and library routes"
```

---

### Task 4: Create EditorPage.vue

**Files:**
- Create: `frontend/src/pages/EditorPage.vue`

The editor page is the current `App.vue` logic adapted to:
- Use `pattern.path` (string like `practice/triplets/my-groove`) instead of `pattern.id`
- Show an editable path breadcrumb in the controls bar
- No sidebar library — that's now `/library`
- On load, read current pattern from `localStorage` key `drum-practice-draft`
- Autosave to backend uses `createPattern` on first save, `updatePattern` on subsequent
- "Open Library" is handled by router link in the shell, not here

- [ ] **Step 1: Create frontend/src/pages/ directory and EditorPage.vue**

```bash
mkdir -p "/Users/vlado/Documents/dev/drum practice/frontend/src/pages"
```

Create `frontend/src/pages/EditorPage.vue` with:

```vue
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import PatternGrid from '../components/PatternGrid.vue'
import { useSequencer } from '../composables/useSequencer'
import { api } from '../lib/api'
import {
  PRESETS,
  SUBDIVISION_OPTIONS,
  TIME_SIGNATURE_OPTIONS,
  TRACKS,
  clonePattern,
  createEmptyPattern,
  hasAnyNotes,
  normalizePattern,
  reshapeTracks,
} from '../lib/patterns'

const STORAGE_KEY = 'drum-practice-draft'
const router = useRouter()

const pattern = ref(readStoredDraft())
const savingState = ref('idle')
const statusMessage = ref('Ready')
const suppressAutosave = ref(false)
const hideUnusedTracks = ref(false)

// Undo/redo
const past = ref([])
const future = ref([])
const MAX_HISTORY = 50

function snapshot() {
  return {
    tracks: JSON.parse(JSON.stringify(pattern.value.tracks)),
    beatSubdivisions: [...pattern.value.beatSubdivisions],
    beatsPerBar: pattern.value.beatsPerBar,
    beatUnit: pattern.value.beatUnit,
    steps: pattern.value.steps,
  }
}

const canUndo = computed(() => past.value.length > 0)
const canRedo = computed(() => future.value.length > 0)

function pushHistory() {
  past.value.push(snapshot())
  if (past.value.length > MAX_HISTORY) past.value.shift()
  future.value = []
}

function undo() {
  if (!canUndo.value) return
  future.value.push(snapshot())
  const prev = past.value.pop()
  suppressAutosave.value = true
  pattern.value = normalizePattern({ ...pattern.value, ...prev })
  suppressAutosave.value = false
  resetPlayback()
}

function redo() {
  if (!canRedo.value) return
  past.value.push(snapshot())
  const next = future.value.pop()
  suppressAutosave.value = true
  pattern.value = normalizePattern({ ...pattern.value, ...next })
  suppressAutosave.value = false
  resetPlayback()
}

let autosaveTimer = null

const { currentStep, isPlaying, resetPlayback, toggleCell, togglePlayback, stopPlayback } = useSequencer(pattern)

const displayStep = computed(() =>
  currentStep.value >= 0 ? `${currentStep.value + 1} / ${pattern.value.steps}` : 'Ready'
)

const visibleTracks = computed(() => {
  if (!hideUnusedTracks.value) return TRACKS
  const used = TRACKS.filter((track) => hasAnyNotes(pattern.value, track.id))
  return used.length ? used : TRACKS
})

// Editable path breadcrumb
const editingPath = ref(false)
const editPathValue = ref('')

function startEditPath() {
  editPathValue.value = pattern.value.path || ''
  editingPath.value = true
}

async function commitEditPath() {
  editingPath.value = false
  const newPath = editPathValue.value.trim().replace(/^\/+|\/+$/g, '')
  if (!newPath || newPath === pattern.value.path) return
  if (pattern.value.path) {
    try {
      const moved = await api.movePattern(pattern.value.path, newPath)
      pattern.value = normalizePattern({ ...pattern.value, path: moved.path })
      statusMessage.value = `Moved to ${moved.path}`
    } catch (error) {
      statusMessage.value = error.message
    }
  } else {
    pattern.value = { ...pattern.value, path: newPath }
  }
}

function pathSegments() {
  if (!pattern.value.path) return []
  return pattern.value.path.split('/')
}

function readStoredDraft() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw ? normalizePattern(JSON.parse(raw)) : normalizePattern(createEmptyPattern(60, 4, 4))
  } catch {
    return normalizePattern(createEmptyPattern(60, 4, 4))
  }
}

function persistDraft() {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pattern.value))
}

function createPayload() {
  return {
    name: pattern.value.name.trim() || 'New Pattern',
    bpm: pattern.value.bpm,
    steps: pattern.value.steps,
    beats_per_bar: pattern.value.beatsPerBar,
    beat_unit: pattern.value.beatUnit,
    beat_subdivisions: [...pattern.value.beatSubdivisions],
    tracks: clonePattern(pattern.value.tracks),
  }
}

function rebuildPattern(nextBeatSubdivisions, overrides = {}) {
  const tracks = reshapeTracks(pattern.value.tracks, pattern.value.beatSubdivisions, nextBeatSubdivisions)
  pattern.value = normalizePattern({
    ...pattern.value,
    ...overrides,
    steps: nextBeatSubdivisions.reduce((sum, v) => sum + v, 0),
    beatSubdivisions: nextBeatSubdivisions,
    tracks,
  })
  resetPlayback()
}

function scheduleAutosave() {
  if (!pattern.value.path || suppressAutosave.value) return
  if (autosaveTimer) window.clearTimeout(autosaveTimer)
  savingState.value = 'saving'
  autosaveTimer = window.setTimeout(async () => {
    try {
      // Try update first, fall back to create if not found
      let saved
      try {
        saved = await api.updatePattern(pattern.value.path, createPayload())
      } catch {
        saved = await api.createPattern(pattern.value.path, createPayload())
      }
      pattern.value = normalizePattern({ ...pattern.value, ...saved, path: saved.path })
      savingState.value = 'saved'
      statusMessage.value = 'Saved'
    } catch (error) {
      savingState.value = 'error'
      statusMessage.value = error.message
    }
  }, 450)
}

async function saveAs() {
  const path = pattern.value.path
  if (!path) {
    statusMessage.value = 'Set a path first (e.g. practice/my-groove)'
    return
  }
  try {
    suppressAutosave.value = true
    let saved
    try {
      saved = await api.updatePattern(path, createPayload())
    } catch {
      saved = await api.createPattern(path, createPayload())
    }
    pattern.value = normalizePattern({ ...pattern.value, ...saved, path: saved.path })
    savingState.value = 'saved'
    statusMessage.value = `Saved: ${saved.path}`
  } catch (error) {
    savingState.value = 'error'
    statusMessage.value = error.message
  } finally {
    suppressAutosave.value = false
  }
}

async function newPattern() {
  stopPlayback()
  pattern.value = normalizePattern(createEmptyPattern(60, 4, 4))
  past.value = []
  future.value = []
  savingState.value = 'idle'
  statusMessage.value = 'New pattern'
  resetPlayback()
}

async function loadPreset(presetId) {
  const preset = PRESETS.find((e) => e.id === presetId)
  if (!preset) return
  stopPlayback()
  pattern.value = normalizePattern({ ...preset, path: null })
  past.value = []
  future.value = []
  savingState.value = 'idle'
  statusMessage.value = `Loaded preset: ${preset.name}`
  resetPlayback()
}

function handleToggleCell(trackId, index, accent) {
  pushHistory()
  toggleCell(trackId, index, accent)
}

function handleBeatSubdivisionChange(beatIndex, subdivision) {
  pushHistory()
  const next = [...pattern.value.beatSubdivisions]
  next[beatIndex] = subdivision
  rebuildPattern(next)
}

function updateTimeSignature(signatureId) {
  const nextSignature = TIME_SIGNATURE_OPTIONS.find((o) => o.id === signatureId)
  if (!nextSignature) return
  pushHistory()
  const current = pattern.value.beatSubdivisions
  const nextBeatSubdivisions = Array.from({ length: nextSignature.beatsPerBar }, (_, i) => current[i] ?? 4)
  rebuildPattern(nextBeatSubdivisions, {
    beatsPerBar: nextSignature.beatsPerBar,
    beatUnit: nextSignature.beatUnit,
  })
}

function downloadPattern() {
  const blob = new Blob([JSON.stringify(createPayload(), null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${pattern.value.name || 'pattern'}.json`
  link.click()
  URL.revokeObjectURL(url)
}

async function loadFromFile(event) {
  const file = event.target.files?.[0]
  if (!file) return
  try {
    stopPlayback()
    const parsed = normalizePattern(JSON.parse(await file.text()))
    pattern.value = parsed
    past.value = []
    future.value = []
    savingState.value = 'idle'
    statusMessage.value = 'Pattern imported from JSON'
    resetPlayback()
  } catch {
    savingState.value = 'error'
    statusMessage.value = 'Could not load pattern JSON'
  } finally {
    event.target.value = ''
  }
}

function autosaveLabel() {
  if (!pattern.value.path) return 'Unsaved'
  if (savingState.value === 'saving') return 'Saving...'
  if (savingState.value === 'error') return 'Save error'
  return 'Saved'
}

function handleKeydown(event) {
  if (event.code === 'Space' && event.target === document.body) {
    event.preventDefault()
    togglePlayback()
    return
  }
  if (event.key === 'z' && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
    event.preventDefault()
    undo()
    return
  }
  if (event.key === 'z' && (event.ctrlKey || event.metaKey) && event.shiftKey) {
    event.preventDefault()
    redo()
  }
}

watch(pattern, () => { persistDraft(); scheduleAutosave() }, { deep: true })

watch(() => pattern.value.bpm, (value) => {
  const clamped = Math.max(40, Math.min(200, Number(value) || 60))
  if (clamped !== pattern.value.bpm) pattern.value.bpm = clamped
})

onMounted(() => { window.addEventListener('keydown', handleKeydown) })

onBeforeUnmount(() => {
  if (autosaveTimer) window.clearTimeout(autosaveTimer)
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <div class="space-y-3">
    <!-- Controls bar -->
    <div class="border border-black/10 bg-white px-3 py-2 shadow-panel">
      <div class="flex flex-wrap items-center gap-2">
        <!-- Path breadcrumb -->
        <div class="min-w-[200px] flex-1 border border-black/10 bg-canvas px-3 py-1.5 text-sm">
          <div v-if="editingPath" class="flex items-center gap-1">
            <input
              v-model="editPathValue"
              class="flex-1 bg-transparent outline-none text-sm"
              placeholder="folder/subfolder/pattern-name"
              @blur="commitEditPath"
              @keydown.enter="commitEditPath"
              @keydown.esc="editingPath = false"
              autofocus
            />
          </div>
          <div v-else class="flex items-center gap-1 cursor-text" @click="startEditPath">
            <span v-if="!pattern.path" class="text-black/35 italic">Click to set path…</span>
            <template v-else>
              <template v-for="(seg, i) in pathSegments()" :key="i">
                <span v-if="i > 0" class="text-black/30">/</span>
                <span :class="i === pathSegments().length - 1 ? 'font-semibold' : 'text-black/55'">{{ seg }}</span>
              </template>
            </template>
          </div>
        </div>

        <!-- Pattern name -->
        <label class="min-w-[160px] border border-black/10 bg-canvas px-3 py-1.5 text-sm">
          <input
            v-model="pattern.name"
            type="text"
            maxlength="120"
            class="w-full bg-transparent outline-none"
            placeholder="Pattern name"
          />
        </label>

        <!-- Play -->
        <button
          type="button"
          class="flex h-9 w-9 items-center justify-center border border-black/15 bg-ink text-sm text-white hover:bg-black"
          @click="togglePlayback"
        >{{ isPlaying ? '■' : '▶' }}</button>

        <!-- Undo/Redo -->
        <button
          type="button"
          class="flex h-9 w-9 items-center justify-center border border-black/15 bg-white text-sm font-semibold hover:bg-black hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          :disabled="!canUndo"
          title="Undo (Ctrl+Z)"
          @click="undo"
        >↩</button>
        <button
          type="button"
          class="flex h-9 w-9 items-center justify-center border border-black/15 bg-white text-sm font-semibold hover:bg-black hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          :disabled="!canRedo"
          title="Redo (Ctrl+Shift+Z)"
          @click="redo"
        >↪</button>

        <!-- BPM -->
        <label class="flex items-center gap-2 border border-black/10 bg-canvas px-3 py-1.5 text-sm">
          <span class="text-xs uppercase tracking-[0.18em] text-black/55">BPM</span>
          <input v-model.number="pattern.bpm" type="number" min="40" max="200" class="w-14 bg-transparent text-right outline-none" />
        </label>

        <!-- Meter -->
        <label class="flex items-center gap-2 border border-black/10 bg-canvas px-3 py-1.5 text-sm">
          <span class="text-xs uppercase tracking-[0.18em] text-black/55">Meter</span>
          <select
            :value="`${pattern.beatsPerBar}/${pattern.beatUnit}`"
            class="bg-transparent outline-none"
            @change="updateTimeSignature($event.target.value)"
          >
            <option v-for="option in TIME_SIGNATURE_OPTIONS" :key="option.id" :value="option.id">{{ option.id }}</option>
          </select>
        </label>

        <button
          type="button"
          class="border border-black/15 bg-white px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
          @click="hideUnusedTracks = !hideUnusedTracks"
        >{{ hideUnusedTracks ? 'Show All' : 'Hide Unused' }}</button>

        <button
          type="button"
          class="border border-black/15 bg-white px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
          @click="newPattern"
        >New</button>

        <label class="flex cursor-pointer items-center justify-center border border-black/15 bg-white px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white">
          Load JSON
          <input type="file" accept="application/json" class="hidden" @change="loadFromFile" />
        </label>

        <button
          type="button"
          class="border border-black/15 bg-white px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
          @click="downloadPattern"
        >Download JSON</button>
      </div>
    </div>

    <!-- Step indicator -->
    <div class="flex items-center justify-between px-1 text-xs uppercase tracking-[0.18em] text-black/50">
      <span>{{ pattern.beatsPerBar }}/{{ pattern.beatUnit }} · {{ pattern.beatSubdivisions.join(' - ') }}</span>
      <span>{{ displayStep }} · {{ autosaveLabel() }}</span>
    </div>

    <!-- Grid -->
    <PatternGrid
      :current-step="currentStep"
      :pattern="pattern"
      :tracks="visibleTracks"
      :subdivision-options="SUBDIVISION_OPTIONS"
      @toggle-cell="handleToggleCell"
      @change-beat-subdivision="handleBeatSubdivisionChange"
    />

    <!-- Status -->
    <div class="border border-black/10 bg-canvas px-3 py-2 text-sm text-black/65">
      {{ statusMessage }}
    </div>

    <!-- Presets -->
    <div class="border border-black/10 bg-white p-3 shadow-panel">
      <div class="mb-2 border-b border-black/10 pb-2">
        <h2 class="font-display text-lg">Presets</h2>
      </div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="preset in PRESETS"
          :key="preset.id"
          type="button"
          class="border border-black/10 bg-canvas px-3 py-1.5 text-sm hover:border-black/25 hover:bg-canvas"
          @click="loadPreset(preset.id)"
        >{{ preset.name }}</button>
      </div>
    </div>
  </div>
</template>
```

- [ ] **Step 2: Also update normalizePattern in patterns.js to handle path field**

Read `frontend/src/lib/patterns.js` and find the `normalizePattern` function. It currently maps API fields to camelCase. Add `path` passthrough so it's preserved:

```js
export function normalizePattern(raw) {
  return {
    path: raw.path ?? null,
    name: raw.name ?? 'New Pattern',
    bpm: raw.bpm ?? 60,
    beatsPerBar: raw.beats_per_bar ?? raw.beatsPerBar ?? 4,
    beatUnit: raw.beat_unit ?? raw.beatUnit ?? 4,
    beatSubdivisions: raw.beat_subdivisions ?? raw.beatSubdivisions ?? [4, 4, 4, 4],
    steps: raw.steps ?? 16,
    tracks: raw.tracks ?? {},
  }
}
```

(Find the existing `normalizePattern` function and replace it with the above — the only change is adding `path: raw.path ?? null`.)

- [ ] **Step 3: Build to verify**

```bash
cd "/Users/vlado/Documents/dev/drum practice/frontend" && bun run build 2>&1 | tail -5
```

Expected: build succeeds or only fails on missing LibraryPage (not EditorPage).

- [ ] **Step 4: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add frontend/src/pages/EditorPage.vue frontend/src/lib/patterns.js && git commit -m "feat: EditorPage with path breadcrumb and path-based save"
```

---

### Task 5: Create LibraryPage.vue

**Files:**
- Create: `frontend/src/pages/LibraryPage.vue`

The library page:
- Fetches all patterns from `GET /api/patterns`
- Builds a nested folder tree from the `path` field (e.g. `practice/triplets/my-groove` → folder `practice` → subfolder `triplets` → pattern `my-groove`)
- Renders collapsible folder nodes and pattern rows
- Clicking a pattern navigates to `/` and stores the pattern in localStorage so the editor picks it up
- Has a delete button per pattern
- Shows pattern name and BPM in each row

- [ ] **Step 1: Create LibraryPage.vue**

Create `frontend/src/pages/LibraryPage.vue` with:

```vue
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../lib/api'
import { normalizePattern } from '../lib/patterns'

const STORAGE_KEY = 'drum-practice-draft'
const router = useRouter()

const patterns = ref([])
const loading = ref(false)
const error = ref(null)

onMounted(fetchPatterns)

async function fetchPatterns() {
  loading.value = true
  error.value = null
  try {
    patterns.value = await api.listPatterns()
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

// Build nested tree from flat pattern list
const tree = computed(() => buildTree(patterns.value))

function buildTree(items) {
  const root = { folders: {}, patterns: [] }
  for (const item of items) {
    const parts = item.path.split('/')
    const patternName = parts[parts.length - 1]
    const folderParts = parts.slice(0, -1)
    let node = root
    for (const part of folderParts) {
      if (!node.folders[part]) {
        node.folders[part] = { folders: {}, patterns: [] }
      }
      node = node.folders[part]
    }
    node.patterns.push({ ...item, displayName: patternName })
  }
  return root
}

const collapsed = ref(new Set())

function toggleCollapse(key) {
  if (collapsed.value.has(key)) {
    collapsed.value.delete(key)
  } else {
    collapsed.value.add(key)
  }
}

function openPattern(pattern) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizePattern(pattern)))
  router.push('/')
}

async function deletePattern(path) {
  try {
    await api.deletePattern(path)
    await fetchPatterns()
  } catch (e) {
    error.value = e.message
  }
}
</script>

<template>
  <div class="mx-auto max-w-2xl px-4 py-6">
    <div class="mb-4 flex items-center justify-between">
      <h1 class="font-display text-2xl">Library</h1>
      <span class="text-sm text-black/50">{{ patterns.length }} patterns</span>
    </div>

    <div v-if="loading" class="text-sm text-black/50 py-4">Loading…</div>
    <div v-else-if="error" class="text-sm text-rust py-4">{{ error }}</div>
    <div v-else-if="!patterns.length" class="border border-black/10 bg-canvas px-4 py-6 text-sm text-black/50">
      No patterns saved yet. Go to the editor and set a path to save your first pattern.
    </div>

    <div v-else class="border border-black/10 bg-white shadow-panel">
      <FolderNode
        :node="tree"
        :collapsed="collapsed"
        path-prefix=""
        @toggle="toggleCollapse"
        @open="openPattern"
        @delete="deletePattern"
      />
    </div>
  </div>
</template>
```

Then add the `FolderNode` component inline in the same file, above `<template>`:

Add this component registration in the `<script setup>`:

```js
// Recursive folder node component defined inline
import { defineComponent, h, resolveComponent } from 'vue'
```

Actually, use a simpler approach — define `FolderNode` as a separate local component in the same file using `<script>` options or just render it recursively. The cleanest approach for Vue 3 is a separate file.

**Replace the LibraryPage.vue entirely** with this version that uses a recursive render function component defined inline:

```vue
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../lib/api'
import { normalizePattern } from '../lib/patterns'

const STORAGE_KEY = 'drum-practice-draft'
const router = useRouter()

const patterns = ref([])
const loading = ref(false)
const statusMessage = ref('')

onMounted(fetchPatterns)

async function fetchPatterns() {
  loading.value = true
  try {
    patterns.value = await api.listPatterns()
  } catch (e) {
    statusMessage.value = e.message
  } finally {
    loading.value = false
  }
}

// Build nested tree: { folders: { name: node }, patterns: [PatternRead] }
const tree = computed(() => {
  const root = { folders: {}, patterns: [] }
  for (const item of patterns.value) {
    const parts = item.path.split('/')
    let node = root
    for (const part of parts.slice(0, -1)) {
      if (!node.folders[part]) node.folders[part] = { folders: {}, patterns: [] }
      node = node.folders[part]
    }
    node.patterns.push(item)
  }
  return root
})

const collapsed = ref(new Set())

function toggleCollapse(key) {
  const s = new Set(collapsed.value)
  s.has(key) ? s.delete(key) : s.add(key)
  collapsed.value = s
}

function openPattern(pattern) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizePattern(pattern)))
  router.push('/')
}

async function deletePattern(path) {
  try {
    await api.deletePattern(path)
    await fetchPatterns()
  } catch (e) {
    statusMessage.value = e.message
  }
}

function patternDisplayName(path) {
  return path.split('/').pop()
}
</script>

<template>
  <div class="mx-auto max-w-2xl px-4 py-6">
    <div class="mb-4 flex items-center justify-between">
      <h1 class="font-display text-2xl">Library</h1>
      <span class="text-sm text-black/50">{{ patterns.length }} patterns</span>
    </div>

    <div v-if="loading" class="text-sm text-black/50 py-4">Loading…</div>

    <div v-else-if="!patterns.length" class="border border-black/10 bg-canvas px-4 py-6 text-sm text-black/50">
      No patterns saved yet. Go to the editor, set a path (e.g. <code>practice/my-groove</code>), and it will auto-save here.
    </div>

    <div v-else class="border border-black/10 bg-white shadow-panel divide-y divide-black/5">
      <TreeNode
        :node="tree"
        :collapsed="collapsed"
        node-key=""
        :depth="0"
        @toggle="toggleCollapse"
        @open="openPattern"
        @delete="deletePattern"
      />
    </div>

    <div v-if="statusMessage" class="mt-3 text-sm text-black/60">{{ statusMessage }}</div>
  </div>
</template>
```

Then create `frontend/src/components/TreeNode.vue`:

```vue
<script setup>
defineProps({
  node: { type: Object, required: true },
  collapsed: { type: Object, required: true },  // Set
  nodeKey: { type: String, required: true },
  depth: { type: Number, default: 0 },
})

const emit = defineEmits(['toggle', 'open', 'delete'])

function patternDisplayName(path) {
  return path.split('/').pop()
}
</script>

<template>
  <div>
    <!-- Folders -->
    <template v-for="(child, folderName) in node.folders" :key="folderName">
      <div
        class="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-canvas select-none border-b border-black/5"
        :style="{ paddingLeft: `${12 + depth * 16}px` }"
        @click="emit('toggle', nodeKey ? `${nodeKey}/${folderName}` : folderName)"
      >
        <span class="text-black/40 text-xs w-3">{{ collapsed.has(nodeKey ? `${nodeKey}/${folderName}` : folderName) ? '▶' : '▼' }}</span>
        <span class="text-sm font-semibold">{{ folderName }}</span>
        <span class="text-xs text-black/40 ml-auto">{{ Object.keys(child.folders).length + child.patterns.length }}</span>
      </div>
      <div v-if="!collapsed.has(nodeKey ? `${nodeKey}/${folderName}` : folderName)">
        <TreeNode
          :node="child"
          :collapsed="collapsed"
          :node-key="nodeKey ? `${nodeKey}/${folderName}` : folderName"
          :depth="depth + 1"
          @toggle="emit('toggle', $event)"
          @open="emit('open', $event)"
          @delete="emit('delete', $event)"
        />
      </div>
    </template>

    <!-- Patterns -->
    <div
      v-for="pattern in node.patterns"
      :key="pattern.path"
      class="flex items-center gap-3 px-3 py-2 border-b border-black/5 hover:bg-canvas/60"
      :style="{ paddingLeft: `${12 + depth * 16}px` }"
    >
      <div class="min-w-0 flex-1">
        <p class="text-sm font-semibold truncate">{{ patternDisplayName(pattern.path) }}</p>
        <p class="text-xs text-black/50">{{ pattern.name }} · {{ pattern.bpm }} BPM · {{ pattern.steps }} steps</p>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button
          type="button"
          class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
          title="Open in editor"
          @click="emit('open', pattern)"
        >↺</button>
        <button
          type="button"
          class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-rust hover:text-white"
          title="Delete"
          @click="emit('delete', pattern.path)"
        >×</button>
      </div>
    </div>
  </div>
</template>
```

- [ ] **Step 2: Build to verify**

```bash
cd "/Users/vlado/Documents/dev/drum practice/frontend" && bun run build 2>&1 | tail -10
```

Expected: build succeeds.

- [ ] **Step 3: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add frontend/src/pages/LibraryPage.vue frontend/src/components/TreeNode.vue && git commit -m "feat: LibraryPage with recursive folder tree"
```

---

### Task 6: Update App.vue shell and delete PatternLibrary

**Files:**
- Modify: `frontend/src/App.vue`
- Delete: `frontend/src/components/PatternLibrary.vue`

- [ ] **Step 1: Replace App.vue with thin shell**

Replace `frontend/src/App.vue` with:

```vue
<script setup>
import { RouterLink, RouterView } from 'vue-router'
</script>

<template>
  <div class="mx-auto flex min-h-screen max-w-screen-2xl flex-col px-4 py-4 sm:px-6 lg:px-8">
    <header class="mb-4 border border-black/10 bg-white px-4 py-3 shadow-panel">
      <div class="flex items-center justify-between gap-4">
        <h1 class="font-display text-2xl leading-tight">Drum Practice Sequencer</h1>
        <nav class="flex gap-2">
          <RouterLink
            to="/"
            class="border border-black/15 px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
            :class="$route.path === '/' ? 'bg-ink text-white' : 'bg-white'"
          >Editor</RouterLink>
          <RouterLink
            to="/library"
            class="border border-black/15 px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
            :class="$route.path.startsWith('/library') ? 'bg-ink text-white' : 'bg-white'"
          >Library</RouterLink>
        </nav>
      </div>
    </header>

    <main>
      <RouterView />
    </main>
  </div>
</template>
```

- [ ] **Step 2: Delete PatternLibrary.vue**

```bash
rm "/Users/vlado/Documents/dev/drum practice/frontend/src/components/PatternLibrary.vue"
```

- [ ] **Step 3: Build**

```bash
cd "/Users/vlado/Documents/dev/drum practice/frontend" && bun run build
```

Expected: build succeeds with no errors.

- [ ] **Step 4: Rebuild docker and smoke test**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && docker compose build frontend && docker compose up -d frontend
```

Then verify:
- http://127.0.0.1:8080 — editor loads, full width, no sidebar
- Header shows Editor / Library nav links, Editor is highlighted
- Click path breadcrumb area → can type a path like `practice/my-groove`
- Set a path, play with the grid → pattern auto-saves after 450ms
- Click Library in nav → library page loads
- Pattern appears in library under correct folder
- Click ↺ on pattern → navigates to editor with that pattern loaded
- Click × → deletes pattern, list refreshes

- [ ] **Step 5: Commit**

```bash
cd "/Users/vlado/Documents/dev/drum practice" && git add frontend/src/App.vue && git commit -m "feat: App.vue shell with Editor/Library nav, drop PatternLibrary sidebar"
```
