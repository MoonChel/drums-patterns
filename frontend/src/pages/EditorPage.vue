<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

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
const pathInputRef = ref(null)

async function startEditPath() {
  editPathValue.value = pattern.value.path || ''
  editingPath.value = true
  await nextTick()
  pathInputRef.value?.focus()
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
      let saved
      try {
        saved = await api.updatePattern(pattern.value.path, createPayload())
      } catch {
        saved = await api.createPattern(pattern.value.path, createPayload())
      }
      pattern.value = normalizePattern({ ...pattern.value, ...saved, path: saved.path })
      savingState.value = 'saved'
      statusMessage.value = 'Saved'
      window.setTimeout(() => {
        if (savingState.value === 'saved') savingState.value = 'idle'
      }, 2000)
    } catch (error) {
      savingState.value = 'error'
      statusMessage.value = error.message
    }
  }, 450)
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
              ref="pathInputRef"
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
