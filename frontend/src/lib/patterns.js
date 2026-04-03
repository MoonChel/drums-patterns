export const TRACKS = [
  { id: 'kick', name: 'Kick', short: 'BD', badgeClass: 'bg-[#ead7bf]' },
  { id: 'snare', name: 'Snare', short: 'SN', badgeClass: 'bg-[#e7d7d3]' },
  { id: 'hihat', name: 'Hi-hat', short: 'HH', badgeClass: 'bg-[#dce6cd]' },
  { id: 'tomHigh', name: 'Tom High', short: 'TH', badgeClass: 'bg-[#dce1ef]' },
  { id: 'tomMid', name: 'Tom Mid', short: 'TM', badgeClass: 'bg-[#d7dde8]' },
  { id: 'tomLow', name: 'Tom Low', short: 'TL', badgeClass: 'bg-[#d2d7e2]' },
  { id: 'crash', name: 'Crash', short: 'CR', badgeClass: 'bg-[#efe2cc]' },
  { id: 'ride', name: 'Ride', short: 'RD', badgeClass: 'bg-[#e5dfbf]' },
]

export const SUBDIVISION_OPTIONS = [1, 2, 3, 4, 6, 8]

export const TIME_SIGNATURE_OPTIONS = [
  { id: '2/4', beatsPerBar: 2, beatUnit: 4 },
  { id: '3/4', beatsPerBar: 3, beatUnit: 4 },
  { id: '4/4', beatsPerBar: 4, beatUnit: 4 },
  { id: '5/4', beatsPerBar: 5, beatUnit: 4 },
  { id: '6/8', beatsPerBar: 6, beatUnit: 8 },
  { id: '7/8', beatsPerBar: 7, beatUnit: 8 },
  { id: '12/8', beatsPerBar: 12, beatUnit: 8 },
]

export const PRESETS = [
  {
    id: 'basic-rock',
    name: 'Basic Rock Groove',
    bpm: 72,
    beatsPerBar: 4,
    beatUnit: 4,
    beatSubdivisions: [4, 4, 4, 4],
    tracks: {
      kick: [2, 0, 0, 0, 0, 0, 1, 0, 2, 0, 0, 0, 0, 1, 0, 0],
      snare: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
      hihat: [2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1],
      tomHigh: Array(16).fill(0),
      tomMid: Array(16).fill(0),
      tomLow: Array(16).fill(0),
      crash: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      ride: Array(16).fill(0),
    },
  },
  {
    id: 'straight-eighths',
    name: 'Straight 8ths',
    bpm: 68,
    beatsPerBar: 4,
    beatUnit: 4,
    beatSubdivisions: [2, 2, 2, 2],
    tracks: {
      kick: [2, 0, 1, 0, 2, 0, 1, 0],
      snare: [0, 0, 2, 0, 0, 0, 2, 0],
      hihat: [2, 1, 2, 1, 2, 1, 2, 1],
      tomHigh: Array(8).fill(0),
      tomMid: Array(8).fill(0),
      tomLow: Array(8).fill(0),
      crash: Array(8).fill(0),
      ride: Array(8).fill(0),
    },
  },
  {
    id: 'triplets',
    name: 'Triplet Flow',
    bpm: 60,
    beatsPerBar: 4,
    beatUnit: 4,
    beatSubdivisions: [3, 3, 3, 3],
    tracks: {
      kick: [2, 0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 0],
      snare: [0, 0, 0, 2, 0, 0, 0, 0, 0, 2, 0, 0],
      hihat: [2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1],
      tomHigh: Array(12).fill(0),
      tomMid: Array(12).fill(0),
      tomLow: Array(12).fill(0),
      crash: Array(12).fill(0),
      ride: Array(12).fill(0),
    },
  },
]

export function getTotalSteps(beatSubdivisions) {
  return beatSubdivisions.reduce((sum, value) => sum + value, 0)
}

function normalizeBeatSubdivisions(input, beatsPerBar, steps) {
  const source = Array.isArray(input) ? input.map((value) => Number(value) || 0) : []
  const filtered = source.filter((value) => SUBDIVISION_OPTIONS.includes(value))
  if (filtered.length === beatsPerBar) {
    return filtered
  }

  if (steps && Number.isInteger(steps / beatsPerBar)) {
    const perBeat = steps / beatsPerBar
    if (SUBDIVISION_OPTIONS.includes(perBeat)) {
      return Array(beatsPerBar).fill(perBeat)
    }
  }

  return Array(beatsPerBar).fill(4)
}

export function createEmptyPattern(bpm = 60, beatsPerBar = 4, beatUnit = 4) {
  const beatSubdivisions = Array(beatsPerBar).fill(4)
  const steps = getTotalSteps(beatSubdivisions)
  const tracks = {}
  for (const track of TRACKS) {
    tracks[track.id] = Array(steps).fill(0)
  }
  return {
    name: 'New Practice Loop',
    bpm,
    beatsPerBar,
    beatUnit,
    beatSubdivisions,
    steps,
    tracks,
  }
}

export function normalizeTrack(values, steps) {
  const source = Array.isArray(values) ? values : []
  return Array.from({ length: steps }, (_, index) => {
    const value = Number(source[index] || 0)
    return value === 2 ? 2 : value > 0 ? 1 : 0
  })
}

export function normalizePattern(input) {
  const beatsPerBar = Number(input?.beatsPerBar ?? input?.beats_per_bar) || 4
  const beatUnit = Number(input?.beatUnit ?? input?.beat_unit) || 4
  const provisionalSteps = Number(input?.steps) || 16
  const beatSubdivisions = normalizeBeatSubdivisions(input?.beatSubdivisions ?? input?.beat_subdivisions, beatsPerBar, provisionalSteps)
  const steps = getTotalSteps(beatSubdivisions)

  const legacyTracks = { ...(input?.tracks || {}) }
  if (!legacyTracks.tomMid && Array.isArray(legacyTracks.tom)) {
    legacyTracks.tomMid = legacyTracks.tom
  }

  const tracks = {}
  for (const track of TRACKS) {
    tracks[track.id] = normalizeTrack(legacyTracks[track.id], steps)
  }

  return {
    path: input?.path ?? null,
    id: input?.id ?? null,
    name: input?.name?.trim() || 'New Practice Loop',
    bpm: Math.max(40, Math.min(200, Number(input?.bpm) || 60)),
    beatsPerBar,
    beatUnit,
    beatSubdivisions,
    steps,
    tracks,
    created_at: input?.created_at ?? null,
    updated_at: input?.updated_at ?? null,
  }
}

export function clonePattern(pattern) {
  return JSON.parse(JSON.stringify(pattern))
}

export function hasAnyNotes(pattern, trackId) {
  return (pattern.tracks?.[trackId] || []).some((cell) => cell > 0)
}

export function getBeatRanges(beatSubdivisions) {
  let start = 0
  return beatSubdivisions.map((subdivision, beatIndex) => {
    const range = {
      beatIndex,
      start,
      length: subdivision,
      end: start + subdivision,
    }
    start += subdivision
    return range
  })
}

export function reshapeTracks(existingTracks, oldBeatSubdivisions, newBeatSubdivisions) {
  const oldRanges = getBeatRanges(oldBeatSubdivisions)
  const newRanges = getBeatRanges(newBeatSubdivisions)
  const reshaped = {}

  for (const track of TRACKS) {
    const source = existingTracks?.[track.id] || []
    const next = []

    for (let beatIndex = 0; beatIndex < newRanges.length; beatIndex += 1) {
      const oldRange = oldRanges[beatIndex]
      const newRange = newRanges[beatIndex]
      const sourceSlice = oldRange ? source.slice(oldRange.start, oldRange.end) : []

      for (let stepIndex = 0; stepIndex < newRange.length; stepIndex += 1) {
        next.push(sourceSlice[stepIndex] ?? 0)
      }
    }

    reshaped[track.id] = next
  }

  return reshaped
}

export function getSubdivisionLabel(beatUnit, subdivision) {
  const denominator = beatUnit * subdivision
  if (denominator === 16) {
    return '16th'
  }
  if (denominator === 32) {
    return '32nd'
  }
  if (denominator === 64) {
    return '64th'
  }
  return `${denominator}th`
}

export function getStepMap(pattern) {
  const beatDuration = (60 / pattern.bpm) * (4 / pattern.beatUnit)
  const beatRanges = getBeatRanges(pattern.beatSubdivisions)
  return beatRanges.flatMap((range) => {
    const stepDuration = beatDuration / range.length
    return Array.from({ length: range.length }, (_, localIndex) => ({
      index: range.start + localIndex,
      beatIndex: range.beatIndex,
      localIndex,
      duration: stepDuration,
      start: range.start,
      length: range.length,
    }))
  })
}
