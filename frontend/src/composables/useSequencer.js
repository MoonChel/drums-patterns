import { computed, onBeforeUnmount, ref } from 'vue'

import { getStepMap } from '../lib/patterns'
import { metronomeEnabled, playClick } from '../lib/metronome'
import { volume } from '../lib/volume'

const SAMPLE_MAP = {
  kick:    { normal: 'OH/kick_OH_F_1.wav',          accent: 'OH/kick_OH_FF_1.wav' },
  snare:   { normal: 'OH/snare_OH_MP_1.wav',         accent: 'OH/snare_OH_FF_1.wav' },
  hihat:   { normal: 'OH/hihatClosed_OH_P_1.wav',    accent: 'OH/hihatClosed_OH_F_1.wav' },
  hihatOpen: { normal: 'OH/hihatOpen_OH_F_1.wav',   accent: 'OH/hihatOpen_OH_FF_2.wav' },
  tomHigh: { normal: 'OH/hiTom_OH_F_1.wav',          accent: 'OH/hiTom_OH_FF_1.wav' },
  tomMid:  { normal: 'OH/loTom_OH_MP_1.wav',         accent: 'OH/loTom_OH_FF_1.wav' },
  tomLow:  { normal: 'OH/loTom_OH_MP_1.wav',         accent: 'OH/loTom_OH_FF_1.wav', detune: -300 },
  crash:     { normal: 'OH/crash1_OH_P_1.wav',       accent: 'OH/crash1_OH_FF_1.wav' },
  ride:      { normal: 'OH/ride1_OH_MP_1.wav',       accent: 'OH/ride1_OH_FF_1.wav' },
  kick2:     { normal: 'OH/kick2_OH_F_1.wav',        accent: 'OH/kick2_OH_FF_1.wav' },
  snare2:    { normal: 'OH/snare2_OH_MP_1.wav',      accent: 'OH/snare2_OH_FF_1.wav' },
  rimClick:  { normal: 'OH/snareStick_OH_F_1.wav',   accent: 'OH/snareStick_OH_F_1.wav' },
  hihatFoot: { normal: 'OH/hihatFoot_OH_MP_1.wav',   accent: 'OH/hihatFoot_OH_MP_1.wav' },
  china:     { normal: 'OH/china1_OH_FF_1.wav',      accent: 'OH/china1_OH_FF_1.wav' },
  splash:    { normal: 'OH/splash1_OH_P_1.wav',      accent: 'OH/splash1_OH_F_1.wav' },
  cowbell:   { normal: 'OH/cowbell_MP_1.wav',        accent: 'OH/cowbell_FF_1.wav' },
  rideBell:  { normal: 'OH/ride1Bell_OH_F_1.wav',    accent: 'OH/ride1Bell_OH_F_1.wav' },
}

export function useSequencer(pattern) {
  const isPlaying = ref(false)
  const currentStep = ref(-1)
  const mutedTracks = ref(new Set())
  const playheadStep = ref(0)
  const audioContext = ref(null)
  const nextNoteTime = ref(0)
  const schedulerId = ref(null)
  const lookaheadMs = 25
  const scheduleAheadTime = 0.12
  const bufferCache = {}

  const stepMap = computed(() => getStepMap(pattern.value))

  function ensureAudioContext() {
    if (!audioContext.value) {
      audioContext.value = new (window.AudioContext || window.webkitAudioContext)()
      preloadSamples()
    }
    if (audioContext.value.state === 'suspended') {
      audioContext.value.resume()
    }
  }

  async function loadBuffer(url) {
    if (bufferCache[url]) return bufferCache[url]
    const response = await fetch(url)
    const arrayBuffer = await response.arrayBuffer()
    const audioBuffer = await audioContext.value.decodeAudioData(arrayBuffer)
    bufferCache[url] = audioBuffer
    return audioBuffer
  }

  function preloadSamples() {
    for (const entry of Object.values(SAMPLE_MAP)) {
      loadBuffer(`/samples/${entry.normal}`)
      loadBuffer(`/samples/${entry.accent}`)
    }
  }

  function playBuffer(buffer, time, velocity, detune = 0) {
    const ctx = audioContext.value
    const source = ctx.createBufferSource()
    const gain = ctx.createGain()
    source.buffer = buffer
    source.detune.value = detune
    gain.gain.setValueAtTime(Math.min(1, velocity) * (volume.value / 100), time)
    source.connect(gain).connect(ctx.destination)
    source.start(time)
  }

  function playSound(trackId, time, velocity) {
    const entry = SAMPLE_MAP[trackId]
    if (!entry) return
    const url = `/samples/${velocity >= 1 ? entry.accent : entry.normal}`
    const cached = bufferCache[url]
    if (cached) {
      playBuffer(cached, time, velocity, entry.detune ?? 0)
    } else {
      loadBuffer(url).then((buffer) => playBuffer(buffer, time, velocity, entry.detune ?? 0))
    }
  }

  function previewTrack(trackId, velocity) {
    ensureAudioContext()
    playSound(trackId, audioContext.value.currentTime, velocity)
  }

  function toggleCell(trackId, index, accent = false) {
    const current = pattern.value.tracks[trackId][index]
    let next = 0

    if (accent) {
      next = current === 2 ? 0 : 2
    } else {
      next = current === 0 ? 1 : current === 1 ? 2 : 0
    }

    pattern.value.tracks[trackId].splice(index, 1, next)

    if (next > 0) {
      previewTrack(trackId, next === 2 ? 1 : 0.72)
    }
  }

  function getSwingOffset(step) {
    if (!pattern.value.swingSubdivision) return 0
    if (step.localIndex % 2 === 0) return 0
    return (pattern.value.swingAmount - 0.5) * step.duration
  }

  function scheduleStep(time) {
    const step = stepMap.value[playheadStep.value]
    if (!step) {
      return
    }

    const swungTime = time + getSwingOffset(step)

    for (const [trackId, cells] of Object.entries(pattern.value.tracks)) {
      if (mutedTracks.value.has(trackId)) continue
      const value = cells[step.index]
      if (value > 0) {
        playSound(trackId, swungTime, value === 2 ? 1 : 0.72)
      }
    }

    if (metronomeEnabled.value && step.localIndex === 0) {
      playClick(audioContext.value, time, step.beatIndex === 0)
    }

    const delay = Math.max(swungTime - audioContext.value.currentTime, 0) * 1000
    window.setTimeout(() => {
      if (isPlaying.value) {
        currentStep.value = step.index
      }
    }, delay)
  }

  function advanceStep() {
    const step = stepMap.value[playheadStep.value]
    if (!step) {
      return
    }
    nextNoteTime.value += step.duration
    playheadStep.value = (playheadStep.value + 1) % stepMap.value.length
  }

  function scheduler() {
    if (!audioContext.value || !stepMap.value.length) {
      return
    }

    while (nextNoteTime.value < audioContext.value.currentTime + scheduleAheadTime) {
      scheduleStep(nextNoteTime.value)
      advanceStep()
    }
  }

  function startPlayback() {
    ensureAudioContext()
    isPlaying.value = true
    currentStep.value = -1
    playheadStep.value = 0
    nextNoteTime.value = audioContext.value.currentTime + 0.03
    schedulerId.value = window.setInterval(() => scheduler(), lookaheadMs)
  }

  function stopPlayback() {
    isPlaying.value = false
    currentStep.value = -1
    playheadStep.value = 0
    if (schedulerId.value) {
      window.clearInterval(schedulerId.value)
      schedulerId.value = null
    }
  }

  function togglePlayback() {
    if (isPlaying.value) {
      stopPlayback()
      return
    }
    startPlayback()
  }

  function resetPlayback() {
    currentStep.value = -1
    playheadStep.value = 0
  }

  onBeforeUnmount(() => {
    stopPlayback()
  })

  function toggleMute(trackId) {
    const s = new Set(mutedTracks.value)
    s.has(trackId) ? s.delete(trackId) : s.add(trackId)
    mutedTracks.value = s
  }

  return {
    currentStep,
    isPlaying,
    mutedTracks,
    previewTrack,
    resetPlayback,
    toggleCell,
    toggleMute,
    togglePlayback,
    stopPlayback,
  }
}
