# Metronome — Design

**Date:** 2026-04-08

## Overview

Add a metronome that plays synthesized click sounds on every beat while a pattern is playing — in both the editor and the library player. Beat 1 of each bar gets a higher-pitched click (accent); other beats get a lower pitch.

## Global State

A new `frontend/src/lib/metronome.js` module (same pattern as `lib/volume.js`) exports:

- `metronomeEnabled` — Vue `ref<boolean>`, persisted to `localStorage`
- `playClick(ctx: AudioContext, time: number, isDownbeat: boolean)` — schedules a synthesized click at `time` using the given context. Uses an `OscillatorNode` (sine, 1000Hz for downbeat / 600Hz for other beats) + `GainNode` with a 30ms ramp. No samples required.

## Beat Detection

The existing `stepMap` entries (from `lib/patterns.getStepMap`) already carry `localIndex` (position within a beat) and `beatIndex` (beat number within the bar). A step is a beat boundary when `localIndex === 0`. It is the bar downbeat when `localIndex === 0 && beatIndex === 0`.

## Sequencer Integration

Both `useSequencer` (editor) and `useLibraryPlayer` (library) import `metronomeEnabled` and `playClick` from `lib/metronome`. In `scheduleStep`, after scheduling drum sounds:

```js
if (metronomeEnabled.value && step.localIndex === 0) {
  playClick(audioContext, time, step.beatIndex === 0)
}
```

(`audioContext` is a ref in `useSequencer`, a plain variable in `useLibraryPlayer`.)

## UI

Both `EditorPage.vue` and `MiniPlayer.vue` import `metronomeEnabled` and render a toggle button with the `Drum` lucide icon. Active state: `bg-ink text-white`. Because `metronomeEnabled` is module-level, toggling it anywhere toggles it everywhere.

- Editor: `h-9 w-9` button in the controls bar, between redo and BPM
- Library: `h-8 w-8` button next to the play/stop button in each MiniPlayer row

## Files

| File | Change |
|------|--------|
| `frontend/src/lib/metronome.js` | New — global ref + playClick helper |
| `frontend/src/composables/useSequencer.js` | Import metronome, call playClick in scheduleStep |
| `frontend/src/composables/useLibraryPlayer.js` | Import metronome, call playClick in scheduleStep |
| `frontend/src/pages/EditorPage.vue` | Add Drum toggle button in controls bar |
| `frontend/src/components/MiniPlayer.vue` | Add Drum toggle button next to play/stop |
