# MIDI Import + Toolbar Reorganisation — Design

**Date:** 2026-04-07

## Overview

Two changes:
1. Move "New Pattern", "New Folder" buttons from the bottom of LibraryPage into the breadcrumb toolbar row (alongside BPM), and add an "Import MIDI" button there too.
2. Implement browser-side MIDI file parsing that maps GM drum note numbers to app tracks and creates a new pattern.

## UI Changes (LibraryPage.vue only)

### Toolbar row (breadcrumb right side)

Current: `[BPM toggle] [bpm input]`

New: `[+ New Pattern] [+ New Folder] [↑ Import MIDI] [BPM toggle] [bpm input]`

- All buttons use the existing `border border-black/15 bg-white px-2 py-0.5 text-xs font-semibold` style to fit the compact toolbar
- A hidden `<input type="file" ref="midiFileInput" accept=".mid,.midi" class="hidden">` is added to the template; the Import MIDI button calls `.click()` on it
- The old `<!-- Action buttons -->` section at the bottom of the page is removed

### Import MIDI button icon

Use `<Upload />` from `lucide-vue-next`.

## New File: `frontend/src/lib/midi.js`

Single named export:

```js
export async function parseMidiFile(file)
// Returns: { name, bpm, steps, beatsPerBar, beatUnit, beatSubdivisions, tracks }
```

### Dependencies

Install `@tonejs/midi` (browser-compatible MIDI parser).

### Logic

1. Read file as `ArrayBuffer`, parse with `new Midi(buffer)`
2. Find drum track: first track where `channel === 9` (0-indexed channel 10) or `track.instrument.percussion === true`; fall back to first track if none found
3. Extract BPM from `midi.header.tempos[0].bpm`; default to `120` if absent
4. Quantize to **16 steps** (4/4, `beatSubdivisions = [4,4,4,4]`):
   - `stepsPerBeat = 4`
   - For each note: `step = Math.round(note.ticks / midi.header.ppq * stepsPerBeat) % 16`
5. Map GM note number → track ID (see table below); unknown notes are ignored
6. Velocity ≥ 90 → accent (`2`), otherwise normal (`1`); higher accent wins if two notes land on same step
7. `name` = filename without extension

### GM Note → Track ID Map

```js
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
```

## LibraryPage Wiring

New `importMidi(file)` async function:
1. Calls `parseMidiFile(file)`
2. Builds `path = currentFolder ? currentFolder/name : name`
3. Calls `api.createPattern(path, payload)`
4. On success: navigates to `/edit/${path}`
5. On error: sets `statusMessage`

New ref: `midiFileInput` (template ref for the hidden file input).

`<input type="file">` `@change` handler extracts `event.target.files[0]`, calls `importMidi`, then resets `event.target.value = ''` so the same file can be re-imported.

## Scope

- New file: `frontend/src/lib/midi.js`
- Modified: `frontend/src/pages/LibraryPage.vue`
- New dependency: `@tonejs/midi`
- No backend changes
