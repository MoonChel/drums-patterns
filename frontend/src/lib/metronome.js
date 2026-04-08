import { ref, watch } from 'vue'

const stored = localStorage.getItem('drum-practice-metronome')
export const metronomeEnabled = ref(stored === 'true')

watch(metronomeEnabled, (v) => localStorage.setItem('drum-practice-metronome', v))

/**
 * Schedule a synthesized click at `time` using the given AudioContext.
 * isDownbeat: true = beat 1 of bar (1000Hz), false = other beats (600Hz)
 */
export function playClick(ctx, time, isDownbeat) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.value = isDownbeat ? 1000 : 600
  gain.gain.setValueAtTime(0, time)
  gain.gain.linearRampToValueAtTime(0.3, time + 0.005)
  gain.gain.linearRampToValueAtTime(0, time + 0.03)
  osc.connect(gain).connect(ctx.destination)
  osc.start(time)
  osc.stop(time + 0.04)
}
