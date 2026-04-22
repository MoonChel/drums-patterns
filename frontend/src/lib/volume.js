import { ref, watch } from 'vue'

const stored = parseInt(localStorage.getItem('drum-practice-volume') ?? '50', 10)
export const volume = ref(isNaN(stored) ? 50 : stored)

watch(volume, (v) => localStorage.setItem('drum-practice-volume', v))
