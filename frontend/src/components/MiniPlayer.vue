<script setup>
import { computed } from 'vue'
import { Drum, Play, Square } from 'lucide-vue-next'
import { TRACKS } from '../lib/patterns'
import { useLibraryPlayer } from '../composables/useLibraryPlayer'
import { metronomeEnabled } from '../lib/metronome'

const props = defineProps({
  pattern: { type: Object, required: true },
})

const { playingPath, currentStep, toggle } = useLibraryPlayer()

const isPlaying = computed(() => playingPath.value === props.pattern.path)

const activeTracks = computed(() =>
  TRACKS.filter((t) => props.pattern.tracks[t.id]?.some((v) => v > 0))
)
</script>

<template>
  <div class="flex items-center gap-3">
    <!-- Play/stop button -->
    <button
      type="button"
      class="flex h-10 w-10 shrink-0 items-center justify-center border border-black/15 text-base hover:bg-black hover:text-white"
      :class="isPlaying ? 'bg-ink text-white' : 'bg-white'"
      :title="isPlaying ? 'Stop' : 'Play'"
      @click.stop="toggle(pattern)"
    ><Square v-if="isPlaying" class="w-4 h-4" /><Play v-else class="w-4 h-4" /></button>

    <!-- Metronome toggle -->
    <button
      type="button"
      class="flex h-8 w-8 shrink-0 items-center justify-center border border-black/15 hover:bg-black hover:text-white"
      :class="metronomeEnabled ? 'bg-ink text-white' : 'bg-white'"
      title="Toggle metronome"
      @click.stop="metronomeEnabled = !metronomeEnabled"
    ><Drum class="w-3.5 h-3.5" /></button>

    <!-- Mini grid -->
    <div class="min-w-0 flex-1 overflow-hidden">
      <div
        v-for="track in activeTracks"
        :key="track.id"
        class="flex items-center gap-1.5 mb-0.5 last:mb-0"
      >
        <span class="w-6 shrink-0 text-right text-[10px] font-mono text-black/40 leading-none">{{ track.short }}</span>
        <div class="flex flex-1 gap-px">
          <div
            v-for="(val, i) in pattern.tracks[track.id]"
            :key="i"
            class="h-3 flex-1 rounded-[1px] transition-colors duration-75"
            :class="[
              isPlaying && currentStep === i
                ? 'bg-ink'
                : val === 2
                  ? 'bg-black/70'
                  : val === 1
                    ? 'bg-black/35'
                    : 'bg-black/8',
            ]"
          />
        </div>
      </div>
      <div v-if="!activeTracks.length" class="text-xs text-black/30 italic">empty</div>
    </div>
  </div>
</template>
