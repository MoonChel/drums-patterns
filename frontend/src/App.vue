<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import PatternGrid from './components/PatternGrid.vue'
import PatternLibrary from './components/PatternLibrary.vue'
import { useSequencer } from './composables/useSequencer'
import { api } from './lib/api'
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
} from './lib/patterns'

const STORAGE_KEY = 'drum-practice-draft'

const pattern = ref(readStoredDraft())
const patterns = ref([])
const loadingLibrary = ref(false)
const statusMessage = ref('Ready')
const savingState = ref('idle')
const suppressAutosave = ref(false)
const hideUnusedTracks = ref(false)

const past = ref([])   // snapshots before each tracked change
const future = ref([]) // snapshots after undo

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

const MAX_HISTORY = 50

function pushHistory() {
  past.value.push(snapshot())
  if (past.value.length > MAX_HISTORY) {
    past.value.shift()
  }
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

const displayStep = computed(() => {
  return currentStep.value >= 0 ? `${currentStep.value + 1} / ${pattern.value.steps}` : 'Ready'
})

const visibleTracks = computed(() => {
  if (!hideUnusedTracks.value) {
    return TRACKS
  }
  const used = TRACKS.filter((track) => hasAnyNotes(pattern.value, track.id))
  return used.length ? used : TRACKS
})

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
    name: pattern.value.name.trim() || 'New Practice Loop',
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
    steps: nextBeatSubdivisions.reduce((sum, value) => sum + value, 0),
    beatSubdivisions: nextBeatSubdivisions,
    tracks,
  })
  resetPlayback()
}

async function refreshLibrary(selectedId = pattern.value.id) {
  loadingLibrary.value = true
  try {
    patterns.value = await api.listPatterns()
    if (selectedId && !patterns.value.some((entry) => entry.id === selectedId)) {
      pattern.value.id = null
    }
  } catch (error) {
    statusMessage.value = error.message
  } finally {
    loadingLibrary.value = false
  }
}

async function createPatternRecord(source, message) {
  try {
    suppressAutosave.value = true
    const created = await api.createPattern({
      name: source.name,
      bpm: source.bpm,
      steps: source.steps,
      beats_per_bar: source.beatsPerBar,
      beat_unit: source.beatUnit,
      beat_subdivisions: source.beatSubdivisions,
      tracks: source.tracks,
    })
    pattern.value = normalizePattern(created)
    savingState.value = 'saved'
    await refreshLibrary(created.id)
    statusMessage.value = message
  } catch (error) {
    savingState.value = 'error'
    statusMessage.value = error.message
  } finally {
    suppressAutosave.value = false
  }
}

async function createNewPattern() {
  stopPlayback()
  await createPatternRecord(normalizePattern(createEmptyPattern(60, 4, 4)), 'New pattern created')
  resetPlayback()
}

async function loadPreset(presetId) {
  const preset = PRESETS.find((entry) => entry.id === presetId)
  if (!preset) {
    return
  }
  stopPlayback()
  await createPatternRecord(normalizePattern({ ...preset, id: null }), `Created from preset: ${preset.name}`)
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
  const nextSignature = TIME_SIGNATURE_OPTIONS.find((option) => option.id === signatureId)
  if (!nextSignature) {
    return
  }
  pushHistory()
  const current = pattern.value.beatSubdivisions
  const nextBeatSubdivisions = Array.from({ length: nextSignature.beatsPerBar }, (_, index) => current[index] ?? 4)
  rebuildPattern(nextBeatSubdivisions, {
    beatsPerBar: nextSignature.beatsPerBar,
    beatUnit: nextSignature.beatUnit,
  })
}

function scheduleAutosave() {
  if (!pattern.value.id || suppressAutosave.value) {
    return
  }

  if (autosaveTimer) {
    window.clearTimeout(autosaveTimer)
  }

  savingState.value = 'saving'
  autosaveTimer = window.setTimeout(async () => {
    try {
      const saved = await api.updatePattern(pattern.value.id, createPayload())
      pattern.value = normalizePattern(saved)
      savingState.value = 'saved'
      statusMessage.value = 'Saved automatically'
      await refreshLibrary(saved.id)
    } catch (error) {
      savingState.value = 'error'
      statusMessage.value = error.message
    }
  }, 450)
}

async function loadPattern(id) {
  try {
    suppressAutosave.value = true
    stopPlayback()
    const saved = await api.getPattern(id)
    pattern.value = normalizePattern(saved)
    savingState.value = 'saved'
    statusMessage.value = `Loaded: ${pattern.value.name}`
  } catch (error) {
    savingState.value = 'error'
    statusMessage.value = error.message
  } finally {
    suppressAutosave.value = false
  }
}

async function deletePattern(id) {
  try {
    await api.deletePattern(id)
    if (pattern.value.id === id) {
      await createNewPattern()
    } else {
      await refreshLibrary()
      statusMessage.value = 'Pattern deleted'
    }
  } catch (error) {
    savingState.value = 'error'
    statusMessage.value = error.message
  }
}

function downloadPattern() {
  const blob = new Blob([JSON.stringify(createPayload(), null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${pattern.value.name || 'drum-practice-pattern'}.json`
  link.click()
  URL.revokeObjectURL(url)
}

async function loadFromFile(event) {
  const file = event.target.files?.[0]
  if (!file) {
    return
  }

  try {
    stopPlayback()
    const parsed = normalizePattern(JSON.parse(await file.text()))
    await createPatternRecord(parsed, 'Pattern imported from JSON')
    resetPlayback()
  } catch {
    savingState.value = 'error'
    statusMessage.value = 'Could not load pattern JSON'
  } finally {
    event.target.value = ''
  }
}

function playIcon() {
  return isPlaying.value ? '■' : '▶'
}

function autosaveLabel() {
  if (!pattern.value.id) {
    return 'Draft'
  }
  if (savingState.value === 'saving') {
    return 'Saving...'
  }
  if (savingState.value === 'error') {
    return 'Save error'
  }
  return 'Saved'
}

watch(
  pattern,
  () => {
    persistDraft()
    scheduleAutosave()
  },
  { deep: true },
)

watch(
  () => pattern.value.bpm,
  (value) => {
    const clamped = Math.max(40, Math.min(200, Number(value) || 60))
    if (clamped !== pattern.value.bpm) {
      pattern.value.bpm = clamped
    }
  },
)

onMounted(async () => {
  await refreshLibrary()
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  if (autosaveTimer) {
    window.clearTimeout(autosaveTimer)
  }
  window.removeEventListener('keydown', handleKeydown)
})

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
</script>

<template>
  <div class="mx-auto flex min-h-screen max-w-7xl flex-col px-4 py-4 sm:px-6 lg:px-8">
    <header class="mb-4 border border-black/10 bg-white px-4 py-3 shadow-panel">
      <div class="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 class="font-display text-2xl leading-tight">Drum Practice Sequencer</h1>
          <p class="mt-1 text-sm text-black/60">Per-beat subdivisions let you keep a groove and switch to a fill inside the same bar.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class="border border-black/15 bg-white px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
            @click="createNewPattern"
          >
            New
          </button>
          <label class="flex cursor-pointer items-center justify-center border border-black/15 bg-white px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white">
            Load JSON
            <input type="file" accept="application/json" class="hidden" @change="loadFromFile" />
          </label>
        </div>
      </div>
    </header>

    <main class="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
      <PatternLibrary
        :items="patterns"
        :loading="loadingLibrary"
        :presets="PRESETS"
        :selected-id="pattern.id"
        @load="loadPattern"
        @delete="deletePattern"
        @load-preset="loadPreset"
      />

      <section class="space-y-3">
        <div class="border border-black/10 bg-white px-3 py-2 shadow-panel">
          <div class="flex flex-wrap items-center gap-2">
            <label class="min-w-[180px] flex-1 border border-black/10 bg-canvas px-3 py-1.5 text-sm">
              <input
                v-model="pattern.name"
                type="text"
                maxlength="120"
                class="w-full bg-transparent outline-none"
                placeholder="Pattern name"
              />
            </label>

            <button
              type="button"
              class="flex h-9 w-9 items-center justify-center border border-black/15 bg-ink text-sm text-white hover:bg-black"
              @click="togglePlayback"
            >
              {{ playIcon() }}
            </button>
            <button
              type="button"
              class="flex h-9 w-9 items-center justify-center border border-black/15 bg-white text-sm font-semibold hover:bg-black hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
              :disabled="!canUndo"
              title="Undo (Ctrl+Z)"
              @click="undo"
            >
              ↩
            </button>
            <button
              type="button"
              class="flex h-9 w-9 items-center justify-center border border-black/15 bg-white text-sm font-semibold hover:bg-black hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
              :disabled="!canRedo"
              title="Redo (Ctrl+Shift+Z)"
              @click="redo"
            >
              ↪
            </button>

            <label class="flex items-center gap-2 border border-black/10 bg-canvas px-3 py-1.5 text-sm">
              <span class="text-xs uppercase tracking-[0.18em] text-black/55">BPM</span>
              <input v-model.number="pattern.bpm" type="number" min="40" max="200" class="w-14 bg-transparent text-right outline-none" />
            </label>

            <label class="flex items-center gap-2 border border-black/10 bg-canvas px-3 py-1.5 text-sm">
              <span class="text-xs uppercase tracking-[0.18em] text-black/55">Meter</span>
              <select
                :value="`${pattern.beatsPerBar}/${pattern.beatUnit}`"
                class="bg-transparent outline-none"
                @change="updateTimeSignature($event.target.value)"
              >
                <option v-for="option in TIME_SIGNATURE_OPTIONS" :key="option.id" :value="option.id">
                  {{ option.id }}
                </option>
              </select>
            </label>

            <button
              type="button"
              class="border border-black/15 bg-white px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
              @click="hideUnusedTracks = !hideUnusedTracks"
            >
              {{ hideUnusedTracks ? 'Show All' : 'Hide Unused' }}
            </button>

            <button
              type="button"
              class="border border-black/15 bg-white px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
              @click="downloadPattern"
            >
              Download JSON
            </button>
          </div>
        </div>

        <div class="flex items-center justify-between px-1 text-xs uppercase tracking-[0.18em] text-black/50">
          <span>{{ pattern.beatsPerBar }}/{{ pattern.beatUnit }} · {{ pattern.beatSubdivisions.join(' - ') }}</span>
          <span>{{ displayStep }} · {{ autosaveLabel() }}</span>
        </div>

        <PatternGrid
          :current-step="currentStep"
          :pattern="pattern"
          :tracks="visibleTracks"
          :subdivision-options="SUBDIVISION_OPTIONS"
          @toggle-cell="handleToggleCell"
          @change-beat-subdivision="handleBeatSubdivisionChange"
        />

        <div class="border border-black/10 bg-canvas px-3 py-2 text-sm text-black/65">
          {{ statusMessage }}
        </div>
      </section>
    </main>
  </div>
</template>
