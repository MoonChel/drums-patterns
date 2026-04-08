import { ref } from 'vue'
import { getStepMap } from '../lib/patterns'
import { libraryBpm, libraryBpmEnabled } from '../lib/libraryBpm'
import { metronomeEnabled, playClick } from '../lib/metronome'
import { volume } from '../lib/volume'

// Singleton state — one player for the whole library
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

const playingPath = ref(null)
const currentStep = ref(-1)

let audioContext = null
let schedulerId = null
let nextNoteTime = 0
let playheadStep = 0
let activePattern = null
let bufferCache = {}

const lookaheadMs = 25
const scheduleAheadTime = 0.12

function ensureAudioContext() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)()
    preloadSamples()
  }
  if (audioContext.state === 'suspended') audioContext.resume()
}

async function loadBuffer(url) {
  if (bufferCache[url]) return bufferCache[url]
  const response = await fetch(url)
  const arrayBuffer = await response.arrayBuffer()
  const audioBuffer = await audioContext.decodeAudioData(arrayBuffer)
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
  const source = audioContext.createBufferSource()
  const gain = audioContext.createGain()
  source.buffer = buffer
  source.detune.value = detune
  gain.gain.setValueAtTime(Math.min(1, velocity) * (volume.value / 100), time)
  source.connect(gain).connect(audioContext.destination)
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

function getStepMapForPattern(p) {
  if (libraryBpmEnabled.value) {
    return getStepMap({ ...p, bpm: libraryBpm.value })
  }
  return getStepMap(p)
}

function getSwingOffset(step, pattern) {
  if (!pattern.swingSubdivision) return 0
  if (step.localIndex % 2 === 0) return 0
  return (pattern.swingAmount - 0.5) * step.duration
}

function scheduleStep(time) {
  if (!activePattern) return
  const stepMap = getStepMapForPattern(activePattern)
  const step = stepMap[playheadStep]
  if (!step) return

  const swungTime = time + getSwingOffset(step, activePattern)

  for (const [trackId, cells] of Object.entries(activePattern.tracks)) {
    const value = cells[step.index]
    if (value > 0) playSound(trackId, swungTime, value === 2 ? 1 : 0.72)
  }

  if (metronomeEnabled.value && step.localIndex === 0) {
    playClick(audioContext, time, step.beatIndex === 0)
  }

  const delay = Math.max(swungTime - audioContext.currentTime, 0) * 1000
  window.setTimeout(() => {
    if (playingPath.value) currentStep.value = step.index
  }, delay)
}

function advanceStep() {
  if (!activePattern) return
  const stepMap = getStepMapForPattern(activePattern)
  const step = stepMap[playheadStep]
  if (!step) return
  nextNoteTime += step.duration
  playheadStep = (playheadStep + 1) % stepMap.length
}

function scheduler() {
  if (!audioContext || !activePattern) return
  while (nextNoteTime < audioContext.currentTime + scheduleAheadTime) {
    scheduleStep(nextNoteTime)
    advanceStep()
  }
}

function stopCurrent() {
  if (schedulerId) {
    window.clearInterval(schedulerId)
    schedulerId = null
  }
  playingPath.value = null
  currentStep.value = -1
  playheadStep = 0
  activePattern = null
}

function play(pattern) {
  ensureAudioContext()
  stopCurrent()
  activePattern = pattern
  playingPath.value = pattern.path
  currentStep.value = -1
  playheadStep = 0
  nextNoteTime = audioContext.currentTime + 0.03
  schedulerId = window.setInterval(scheduler, lookaheadMs)
}

function stop() {
  stopCurrent()
}

function toggle(pattern) {
  if (playingPath.value === pattern.path) {
    stop()
  } else {
    play(pattern)
  }
}

export function useLibraryPlayer() {
  return { playingPath, currentStep, toggle, stop }
}
