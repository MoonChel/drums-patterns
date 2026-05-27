<script setup>
import { Check, CircleAlert, Loader } from 'lucide-vue-next'
import { getBeatRanges, getSubdivisionLabel } from '../lib/patterns'

const props = defineProps({
  currentStep: { type: Number, required: true },
  pattern: { type: Object, required: true },
  tracks: { type: Array, required: true },
  subdivisionOptions: { type: Array, required: true },
  mutedTracks: { type: Object, default: () => new Set() },
  savingState: { type: String, default: 'idle' },
})

const emit = defineEmits(['toggle-cell', 'change-beat-subdivision', 'toggle-mute'])

const cellColorCache = {}
function trackCellColor(hex) {
  if (cellColorCache[hex]) return cellColorCache[hex]
  let r = parseInt(hex.slice(1, 3), 16)
  let g = parseInt(hex.slice(3, 5), 16)
  let b = parseInt(hex.slice(5, 7), 16)
  const avg = (r + g + b) / 3
  r = Math.max(0, Math.min(255, avg + (r - avg) * 4.5))
  g = Math.max(0, Math.min(255, avg + (g - avg) * 4.5))
  b = Math.max(0, Math.min(255, avg + (b - avg) * 4.5))
  r = Math.round(r * 0.6)
  g = Math.round(g * 0.6)
  b = Math.round(b * 0.6)
  const toHex = (n) => n.toString(16).padStart(2, '0')
  const result = `#${toHex(r)}${toHex(g)}${toHex(b)}`
  cellColorCache[hex] = result
  return result
}

function cellClass(value, isBeatStart, isActiveStep) {
  if (isActiveStep && value > 0) return 'border'
  if (isActiveStep) return 'border-primary bg-primary/20'
  if (value > 0) return 'border'
  return isBeatStart
    ? 'border-base-content/20 bg-base-content/[0.05] hover:border-base-content/40 hover:bg-base-content/[0.08]'
    : 'border-base-content/10 bg-base-100 hover:border-base-content/30 hover:bg-base-200'
}

function cellStyle(value, isActiveStep, color) {
  if (value === 0) return null
  const c = trackCellColor(color)
  const style = { backgroundColor: c, borderColor: c }
  if (value === 2) style.filter = 'brightness(0.82)'
  if (isActiveStep) style.boxShadow = `0 10px 15px -3px ${c}88, 0 4px 6px -4px ${c}66`
  return style
}
</script>

<template>
  <section class="border border-base-content/10 bg-base-100 p-3 shadow-panel">
    <div class="mb-2 flex items-center justify-between gap-4 border-b border-base-content/10 pb-2">
      <div class="flex items-center gap-2">
        <h2 class="font-display text-lg">Practice Loop</h2>
        <Loader v-if="savingState === 'saving'" class="w-3.5 h-3.5 animate-spin opacity-40" />
        <Check v-else-if="savingState === 'saved'" class="w-3.5 h-3.5 text-success" />
        <CircleAlert v-else-if="savingState === 'error'" class="w-3.5 h-3.5 text-error" />
      </div>
      <div class="text-sm text-base-content/60 tabular-nums">
        {{ pattern.beatsPerBar }}/{{ pattern.beatUnit }} · {{ pattern.steps }}
      </div>
    </div>

    <div class="overflow-x-auto">
      <div class="min-w-max space-y-2">
        <div
          class="grid items-end gap-2"
          :style="{ gridTemplateColumns: `78px repeat(${pattern.steps}, minmax(1.65rem, 2.5rem))` }"
        >
          <div class="px-2 text-xs uppercase tracking-[0.14em] text-base-content/45">Beat</div>
          <template v-for="range in getBeatRanges(pattern.beatSubdivisions)" :key="`beat-${range.beatIndex}`">
            <div class="border border-base-content/10 bg-base-200 px-2 py-1" :style="{ gridColumn: `span ${range.length}` }">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-base-content/65">{{ range.beatIndex + 1 }}</span>
                <select
                  class="min-w-0 bg-transparent text-xs outline-none"
                  :value="pattern.beatSubdivisions[range.beatIndex]"
                  @change="emit('change-beat-subdivision', range.beatIndex, Number($event.target.value))"
                >
                  <option v-for="option in subdivisionOptions" :key="option" :value="option">
                    {{ getSubdivisionLabel(pattern.beatUnit, option) }}
                  </option>
                </select>
              </div>
            </div>
          </template>
        </div>

        <div
          v-for="track in tracks"
          :key="track.id"
          class="grid items-center gap-2"
          :style="{ gridTemplateColumns: `78px repeat(${pattern.steps}, minmax(1.65rem, 2.5rem))` }"
        >
          <div
            class="flex items-center justify-between border border-base-content/10 bg-base-200 px-2 py-1.5 cursor-pointer select-none"
            :class="[mutedTracks.has(track.id) ? 'opacity-40' : '']"
            :title="mutedTracks.has(track.id) ? 'Unmute' : 'Mute'"
            @click="emit('toggle-mute', track.id)"
          >
            <div>
              <p class="text-xs font-semibold uppercase tracking-[0.15em]">{{ track.short }}</p>
              <p class="text-xs text-base-content/60">{{ track.name }}</p>
            </div>
            <span v-if="mutedTracks.has(track.id)" class="text-[10px] font-bold text-base-content/50">M</span>
          </div>

          <template v-for="range in getBeatRanges(pattern.beatSubdivisions)" :key="`${track.id}-${range.beatIndex}`">
            <button
              v-for="stepIndex in range.length"
              :key="`${track.id}-${range.start + stepIndex - 1}`"
              type="button"
              class="relative aspect-square border transition"
              :class="[cellClass(pattern.tracks[track.id][range.start + stepIndex - 1], stepIndex === 1, currentStep === range.start + stepIndex - 1), mutedTracks.has(track.id) ? 'opacity-40' : '']"
              :style="cellStyle(pattern.tracks[track.id][range.start + stepIndex - 1], currentStep === range.start + stepIndex - 1, track.color)"
              :aria-label="`${track.name} beat ${range.beatIndex + 1} step ${stepIndex}`"
              @click="emit('toggle-cell', track.id, range.start + stepIndex - 1, $event.shiftKey)"
              @contextmenu.prevent="emit('toggle-cell', track.id, range.start + stepIndex - 1, true)"
            >
              <span
                v-if="pattern.tracks[track.id][range.start + stepIndex - 1] > 0"
                class="absolute inset-0 m-auto rounded-full"
                :class="pattern.tracks[track.id][range.start + stepIndex - 1] === 2 ? 'h-2.5 w-2.5 bg-white' : 'h-1.5 w-1.5 bg-white/90'"
              />
            </button>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>
