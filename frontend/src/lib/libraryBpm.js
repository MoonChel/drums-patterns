import { ref, watch } from 'vue'

const storedEnabled = localStorage.getItem('drum-practice-library-bpm-enabled') === 'true'
const storedBpm = parseInt(localStorage.getItem('drum-practice-library-bpm') ?? '80', 10)

export const libraryBpmEnabled = ref(storedEnabled)
export const libraryBpm = ref(isNaN(storedBpm) ? 80 : Math.max(40, Math.min(200, storedBpm)))

watch(libraryBpmEnabled, (v) => localStorage.setItem('drum-practice-library-bpm-enabled', v))
watch(libraryBpm, (v) => localStorage.setItem('drum-practice-library-bpm', v))
