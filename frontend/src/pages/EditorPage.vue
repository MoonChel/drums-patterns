<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Download, Drum, Play, Square } from 'lucide-vue-next'

import PatternGrid from '../components/PatternGrid.vue'
import { useSequencer } from '../composables/useSequencer'
import { api } from '../lib/api'
import { metronomeEnabled } from '../lib/metronome'
import {
  SUBDIVISION_OPTIONS,
  TIME_SIGNATURE_OPTIONS,
  TRACKS,
  clonePattern,
  createEmptyPattern,
  hasAnyNotes,
  normalizePattern,
  reshapeTracks,
} from '../lib/patterns'

const route = useRoute()
const router = useRouter()

const patternPath = computed(() => route.params.patternPath
  ? (Array.isArray(route.params.patternPath)
      ? route.params.patternPath.join('/')
      : route.params.patternPath)
  : null
)

const pattern = ref(normalizePattern({ ...createEmptyPattern(60, 4, 4), path: patternPath.value }))
const savingState = ref('idle')
const statusMessage = ref('Loading…')
const suppressAutosave = ref(false)
const hideUnusedTracks = ref(false)
const showAdditional = ref(false)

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

const { currentStep, isPlaying, mutedTracks, resetPlayback, toggleCell, toggleMute, togglePlayback, stopPlayback } = useSequencer(pattern)

const displayStep = computed(() =>
  currentStep.value >= 0 ? `${currentStep.value + 1} / ${pattern.value.steps}` : 'Ready'
)

const visibleTracks = computed(() => {
  const pool = TRACKS.filter((t) => !t.additional || showAdditional.value || hasAnyNotes(pattern.value, t.id))
  if (!hideUnusedTracks.value) return pool
  const used = pool.filter((t) => hasAnyNotes(pattern.value, t.id))
  return used.length ? used : pool
})

const pathSegments = computed(() => patternPath.value ? patternPath.value.split('/') : [])

function folderLinkPath(index) {
  // Returns the folder prefix up to (not including) this segment — used for breadcrumb nav
  return pathSegments.value.slice(0, index).join('/')
}

function createPayload() {
  return {
    bpm: pattern.value.bpm,
    steps: pattern.value.steps,
    beats_per_bar: pattern.value.beatsPerBar,
    beat_unit: pattern.value.beatUnit,
    beat_subdivisions: [...pattern.value.beatSubdivisions],
    tracks: clonePattern(pattern.value.tracks),
    swing_subdivision: pattern.value.swingSubdivision,
    swing_amount: pattern.value.swingAmount,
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
  if (!patternPath.value || suppressAutosave.value) return
  if (autosaveTimer) window.clearTimeout(autosaveTimer)
  savingState.value = 'saving'
  autosaveTimer = window.setTimeout(async () => {
    try {
      const saved = await api.updatePattern(patternPath.value, createPayload())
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

function downloadJson() {
  const name = patternPath.value ? patternPath.value.split('/').pop() : 'pattern'
  const blob = new Blob([JSON.stringify(createPayload(), null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}.json`
  a.click()
  URL.revokeObjectURL(url)
}

function autosaveLabel() {
  if (savingState.value === 'saving') return 'Saving...'
  if (savingState.value === 'error') return 'Save error'
  if (savingState.value === 'saved') return 'Saved'
  return ''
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

watch(pattern, () => { scheduleAutosave() }, { deep: true })

watch(() => pattern.value.bpm, (value) => {
  const clamped = Math.max(40, Math.min(200, Number(value) || 60))
  if (clamped !== pattern.value.bpm) pattern.value.bpm = clamped
})

onMounted(async () => {
  window.addEventListener('keydown', handleKeydown)
  if (patternPath.value) {
    try {
      const loaded = await api.getPattern(patternPath.value)
      pattern.value = normalizePattern(loaded)
      statusMessage.value = 'Ready'
    } catch (e) {
      statusMessage.value = e.message
    }
  }
})

onBeforeUnmount(() => {
  if (autosaveTimer) window.clearTimeout(autosaveTimer)
  window.removeEventListener('keydown', handleKeydown)
  stopPlayback()
})
</script>

<template>
  <div class="space-y-3 py-4">
    <!-- Breadcrumb -->
    <div class="flex items-center gap-1 text-sm">
      <button type="button" class="text-black/50 hover:text-black" @click="router.push('/')">Library</button>
      <template v-for="(seg, i) in pathSegments" :key="i">
        <span class="text-black/30">/</span>
        <button
          v-if="i < pathSegments.length - 1"
          type="button"
          class="text-black/50 hover:text-black"
          @click="router.push(`/folder/${pathSegments.slice(0, i + 1).join('/')}`)"
        >{{ seg }}</button>
        <span v-else class="font-semibold">{{ seg }}</span>
      </template>
    </div>

    <!-- Controls bar -->
    <div class="border border-black/10 bg-white px-3 py-2 shadow-panel space-y-2">
      <!-- Line 1: transport + BPM + Meter + JSON -->
      <div class="flex items-center gap-2">
        <!-- Play -->
        <button
          type="button"
          class="flex h-9 w-9 items-center justify-center border border-black/15 bg-ink text-sm text-white hover:bg-black"
          @click="togglePlayback"
        ><Square v-if="isPlaying" class="w-4 h-4" /><Play v-else class="w-4 h-4" /></button>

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

        <!-- Metronome -->
        <button
          type="button"
          class="flex h-9 w-9 items-center justify-center border border-black/15 text-sm font-semibold hover:bg-black hover:text-white"
          :class="metronomeEnabled ? 'bg-ink text-white' : 'bg-white'"
          title="Toggle metronome"
          @click="metronomeEnabled = !metronomeEnabled"
        ><Drum class="w-4 h-4" /></button>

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
          class="ml-auto flex items-center gap-1 border border-black/15 bg-white px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
          title="Download JSON"
          @click="downloadJson"
        ><Download class="w-4 h-4" /><span class="whitespace-nowrap">JSON</span></button>
      </div>

      <!-- Line 2: Swing + Hide Unused + More -->
      <div class="flex items-center gap-2">
        <!-- Swing -->
        <label class="flex items-center gap-2 border border-black/10 bg-canvas px-3 py-1.5 text-sm">
          <span class="text-xs uppercase tracking-[0.18em] text-black/55">Swing</span>
          <select
            :value="pattern.swingSubdivision ?? 'straight'"
            class="bg-transparent outline-none"
            @change="pattern.swingSubdivision = $event.target.value === 'straight' ? null : $event.target.value"
          >
            <option value="straight">Straight</option>
            <option value="8th">8th</option>
            <option value="16th">16th</option>
            <option value="8th-triplet">8th triplet</option>
            <option value="16th-triplet">16th triplet</option>
          </select>
        </label>
        <label v-if="pattern.swingSubdivision" class="flex items-center gap-2 border border-black/10 bg-canvas px-3 py-1.5 text-sm">
          <span class="text-xs uppercase tracking-[0.18em] text-black/55">Amount</span>
          <input
            :value="Math.round(pattern.swingAmount * 100)"
            type="number"
            min="50"
            max="75"
            class="w-10 bg-transparent text-right outline-none"
            @change="pattern.swingAmount = Math.max(0.5, Math.min(0.75, Number($event.target.value) / 100))"
          />
        </label>

        <button
          type="button"
          class="border border-black/15 bg-white px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
          @click="hideUnusedTracks = !hideUnusedTracks"
        >{{ hideUnusedTracks ? 'Show All' : 'Hide Unused' }}</button>
        <button
          type="button"
          class="border border-black/15 px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
          :class="showAdditional ? 'bg-ink text-white' : 'bg-white'"
          @click="showAdditional = !showAdditional"
        >+ More</button>
      </div>
    </div>

    <!-- Step indicator -->
    <div class="flex items-center justify-between px-1 text-xs uppercase tracking-[0.18em] text-black/50">
      <span>{{ pattern.beatsPerBar }}/{{ pattern.beatUnit }} · {{ pattern.beatSubdivisions.join(' - ') }}</span>
      <span>{{ displayStep }}{{ autosaveLabel() ? ' · ' + autosaveLabel() : '' }}</span>
    </div>

    <!-- Grid -->
    <PatternGrid
      :current-step="currentStep"
      :pattern="pattern"
      :tracks="visibleTracks"
      :muted-tracks="mutedTracks"
      :subdivision-options="SUBDIVISION_OPTIONS"
      @toggle-cell="handleToggleCell"
      @change-beat-subdivision="handleBeatSubdivisionChange"
      @toggle-mute="toggleMute"
    />

    <!-- Status -->
    <div class="border border-black/10 bg-canvas px-3 py-2 text-sm text-black/65">
      {{ statusMessage }}
    </div>

  </div>
</template>
