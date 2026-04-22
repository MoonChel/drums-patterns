import { Midi } from '@tonejs/midi'
import { TRACKS } from './patterns'

const GM_MAP = {
  35: 'kick', 36: 'kick',
  38: 'snare', 40: 'snare',
  37: 'rimClick', 39: 'rimClick',
  42: 'hihat', 44: 'hihat',
  46: 'hihatOpen',
  26: 'hihatFoot',
  41: 'tomLow', 43: 'tomLow',
  45: 'tomMid', 47: 'tomMid',
  48: 'tomHigh', 50: 'tomHigh',
  49: 'crash', 57: 'crash',
  51: 'ride', 59: 'ride',
  53: 'rideBell',
  52: 'china',
  55: 'splash',
  56: 'cowbell',
}

const VALID_TRACK_IDS = new Set(TRACKS.map((t) => t.id))

export async function parseMidiFile(file) {
  const buffer = await file.arrayBuffer()
  const midi = new Midi(buffer)

  // Find drum track: channel 9 (0-indexed GM channel 10) or percussion flag
  const drumTrack =
    midi.tracks.find((t) => t.channel === 9 || t.instrument.percussion) ??
    midi.tracks[0]

  if (!drumTrack || drumTrack.notes.length === 0) {
    throw new Error('No notes found in MIDI file')
  }

  const bpm = Math.round(midi.header.tempos[0]?.bpm ?? 120)
  const steps = 16
  const beatsPerBar = 4
  const beatUnit = 4
  const beatSubdivisions = [4, 4, 4, 4]
  const stepsPerBeat = 4

  // Initialise empty tracks
  const tracks = {}
  for (const track of TRACKS) {
    tracks[track.id] = Array(steps).fill(0)
  }

  for (const note of drumTrack.notes) {
    const trackId = GM_MAP[note.midi]
    if (!trackId || !VALID_TRACK_IDS.has(trackId)) continue
    const step = Math.round((note.ticks / midi.header.ppq) * stepsPerBeat) % steps
    const value = note.velocity >= 0.7 ? 2 : 1 // @tonejs/midi normalises velocity to 0–1
    if (value > tracks[trackId][step]) {
      tracks[trackId][step] = value
    }
  }

  const name = file.name.replace(/\.[^.]+$/, '')

  return { name, bpm, steps, beatsPerBar, beatUnit, beatSubdivisions, tracks }
}
