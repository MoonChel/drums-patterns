<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Download, Drum, Info, Play, Square } from 'lucide-vue-next'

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


const visibleTracks = computed(() => {
  const pool = TRACKS.filter((t) => !t.additional || showAdditional.value || hasAnyNotes(pattern.value, t.id))
  if (!hideUnusedTracks.value) return pool
  const used = pool.filter((t) => hasAnyNotes(pattern.value, t.id))
  return used.length ? used : pool
})

const pathSegments = computed(() => patternPath.value ? patternPath.value.split('/') : [])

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
      await api.updatePattern(patternPath.value, createPayload())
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
    <div class="breadcrumbs text-sm">
      <ul>
        <li><a @click.prevent="router.push('/')" class="cursor-pointer">Library</a></li>
        <li v-for="(seg, i) in pathSegments" :key="i">
          <a
            v-if="i < pathSegments.length - 1"
            @click.prevent="router.push(`/folder/${pathSegments.slice(0, i + 1).join('/')}`)"
            class="cursor-pointer"
          >{{ seg }}</a>
          <span v-else class="font-semibold">{{ seg }}</span>
        </li>
      </ul>
    </div>

    <!-- Controls bar -->
    <div class="card bg-base-200 p-3">
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn btn-primary btn-sm" @click="togglePlayback">
          <Square v-if="isPlaying" class="w-4 h-4" /><Play v-else class="w-4 h-4" />
        </button>
        <button type="button" class="btn btn-sm btn-outline" :disabled="!canUndo" title="Undo (Ctrl+Z)" @click="undo">↩</button>
        <button type="button" class="btn btn-sm btn-outline" :disabled="!canRedo" title="Redo (Ctrl+Shift+Z)" @click="redo">↪</button>
        <button
          type="button"
          class="btn btn-sm"
          :class="metronomeEnabled ? 'btn-primary' : 'btn-outline'"
          title="Toggle metronome"
          @click="metronomeEnabled = !metronomeEnabled"
        ><Drum class="w-4 h-4" /></button>

        <div class="join">
          <span class="join-item btn btn-sm btn-ghost no-animation cursor-default text-xs uppercase tracking-widest opacity-60">BPM</span>
          <input v-model.number="pattern.bpm" type="number" min="40" max="200" class="join-item input input-bordered input-sm w-16 text-right" />
        </div>

        <div class="join">
          <span class="join-item btn btn-sm btn-ghost no-animation cursor-default text-xs uppercase tracking-widest opacity-60">Meter</span>
          <select
            :value="`${pattern.beatsPerBar}/${pattern.beatUnit}`"
            class="join-item select select-bordered select-sm"
            @change="updateTimeSignature($event.target.value)"
          >
            <option v-for="option in TIME_SIGNATURE_OPTIONS" :key="option.id" :value="option.id">{{ option.id }}</option>
          </select>
        </div>

        <div class="join">
          <span class="join-item btn btn-sm btn-ghost no-animation cursor-default text-xs uppercase tracking-widest opacity-60">Swing</span>
          <select
            :value="pattern.swingSubdivision ?? 'straight'"
            class="join-item select select-bordered select-sm"
            @change="pattern.swingSubdivision = $event.target.value === 'straight' ? null : $event.target.value"
          >
            <option value="straight">Straight</option>
            <option value="8th">8th</option>
            <option value="16th">16th</option>
            <option value="8th-triplet">8th triplet</option>
            <option value="16th-triplet">16th triplet</option>
          </select>
        </div>
        <div v-if="pattern.swingSubdivision" class="join">
          <span class="join-item btn btn-sm btn-ghost no-animation cursor-default text-xs uppercase tracking-widest opacity-60">Amt</span>
          <input
            :value="Math.round(pattern.swingAmount * 100)"
            type="number"
            min="50"
            max="75"
            class="join-item input input-bordered input-sm w-14 text-right"
            @input="pattern.swingAmount = Math.max(0.5, Math.min(0.75, Number($event.target.value) / 100))"
          />
        </div>

        <button type="button" class="btn btn-sm btn-outline" @click="hideUnusedTracks = !hideUnusedTracks">
          {{ hideUnusedTracks ? 'Show All' : 'Hide Unused' }}
        </button>
        <button
          type="button"
          class="btn btn-sm"
          :class="showAdditional ? 'btn-primary' : 'btn-outline'"
          @click="showAdditional = !showAdditional"
        >+ More</button>

        <button type="button" class="btn btn-sm btn-outline" title="Download JSON" @click="downloadJson">
          <Download class="w-4 h-4" /> JSON
        </button>

        <div class="dropdown dropdown-end">
          <button type="button" tabindex="0" class="btn btn-sm btn-ghost btn-circle" title="Keyboard shortcuts">
            <Info class="w-4 h-4" />
          </button>
          <div tabindex="0" class="dropdown-content menu bg-base-200 rounded-box z-20 w-56 p-3 shadow text-xs space-y-1">
            <p><kbd class="kbd kbd-xs">Space</kbd> Play / Stop</p>
            <p><kbd class="kbd kbd-xs">Ctrl+Z</kbd> Undo</p>
            <p><kbd class="kbd kbd-xs">Ctrl+Shift+Z</kbd> Redo</p>
            <p><kbd class="kbd kbd-xs">Click</kbd> Toggle</p>
            <p><kbd class="kbd kbd-xs">Shift+Click</kbd> Accent</p>
            <p><kbd class="kbd kbd-xs">Right-Click</kbd> Accent</p>
          </div>
        </div>
      </div>
    </div>

    <!-- Grid -->
    <PatternGrid
      :current-step="currentStep"
      :pattern="pattern"
      :saving-state="savingState"
      :tracks="visibleTracks"
      :muted-tracks="mutedTracks"
      :subdivision-options="SUBDIVISION_OPTIONS"
      @toggle-cell="handleToggleCell"
      @change-beat-subdivision="handleBeatSubdivisionChange"
      @toggle-mute="toggleMute"
    />

  </div>
</template>
