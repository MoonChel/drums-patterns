<script setup>
import { getBeatRanges, getSubdivisionLabel } from '../lib/patterns'

const props = defineProps({
  currentStep: { type: Number, required: true },
  pattern: { type: Object, required: true },
  tracks: { type: Array, required: true },
  subdivisionOptions: { type: Array, required: true },
  mutedTracks: { type: Object, default: () => new Set() },
})

const emit = defineEmits(['toggle-cell', 'change-beat-subdivision', 'toggle-mute'])

function cellClass(value, isBeatStart, isActiveStep) {
  if (isActiveStep && value === 2) {
    return 'border-rust bg-rust shadow-lg shadow-orange-300'
  }
  if (isActiveStep && value === 1) {
    return 'border-brass bg-brass shadow-lg shadow-amber-200'
  }
  if (isActiveStep) {
    return 'border-ink bg-ink/20'
  }
  if (value === 2) {
    return 'border-rust bg-rust'
  }
  if (value === 1) {
    return 'border-brass bg-brass'
  }
  return isBeatStart
    ? 'border-black/20 bg-black/[0.05] hover:border-black/40 hover:bg-black/[0.08]'
    : 'border-black/10 bg-white hover:border-black/30 hover:bg-canvas'
}
</script>

<template>
  <section class="border border-black/10 bg-white p-3 shadow-panel">
    <div class="mb-2 flex items-center justify-between gap-4 border-b border-black/10 pb-2">
      <h2 class="font-display text-lg">Practice Loop</h2>
      <div class="text-sm text-black/60 tabular-nums">
        {{ pattern.beatsPerBar }}/{{ pattern.beatUnit }} · {{ pattern.steps }}
      </div>
    </div>

    <div class="overflow-x-auto">
      <div class="min-w-max space-y-2">
        <div
          class="grid items-end gap-2"
          :style="{ gridTemplateColumns: `78px repeat(${pattern.steps}, minmax(1.65rem, 2.5rem))` }"
        >
          <div class="px-2 text-xs uppercase tracking-[0.14em] text-black/45">Beat</div>
          <template v-for="range in getBeatRanges(pattern.beatSubdivisions)" :key="`beat-${range.beatIndex}`">
            <div class="border border-black/10 bg-canvas px-2 py-1" :style="{ gridColumn: `span ${range.length}` }">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-black/65">{{ range.beatIndex + 1 }}</span>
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
            class="flex items-center justify-between border border-black/10 px-2 py-1.5 cursor-pointer select-none"
            :class="[track.badgeClass, mutedTracks.has(track.id) ? 'opacity-40' : '']"
            :title="mutedTracks.has(track.id) ? 'Unmute' : 'Mute'"
            @click="emit('toggle-mute', track.id)"
          >
            <div>
              <p class="text-xs font-semibold uppercase tracking-[0.15em]">{{ track.short }}</p>
              <p class="text-xs text-black/60">{{ track.name }}</p>
            </div>
            <span v-if="mutedTracks.has(track.id)" class="text-[10px] font-bold text-black/50">M</span>
          </div>

          <template v-for="range in getBeatRanges(pattern.beatSubdivisions)" :key="`${track.id}-${range.beatIndex}`">
            <button
              v-for="stepIndex in range.length"
              :key="`${track.id}-${range.start + stepIndex - 1}`"
              type="button"
              class="relative aspect-square border transition"
              :class="[cellClass(pattern.tracks[track.id][range.start + stepIndex - 1], stepIndex === 1, currentStep === range.start + stepIndex - 1), mutedTracks.has(track.id) ? 'opacity-40' : '']"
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
