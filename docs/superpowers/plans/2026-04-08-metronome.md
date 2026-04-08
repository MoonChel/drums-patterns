# Metronome Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a global metronome (synthesized click, accent on beat 1) that works in both the editor and library player, toggled via a shared reactive flag.

**Architecture:** A new `lib/metronome.js` module exports a single `metronomeEnabled` ref (same pattern as `volume.js`). Both `useSequencer` and `useLibraryPlayer` import it and call a shared `playClick(ctx, time, isDownbeat)` helper to schedule oscillator bursts at beat boundaries. Beat boundaries are detected using `localIndex === 0` from the existing `stepMap` entries. Toggle buttons are added to `EditorPage.vue` and `MiniPlayer.vue`.

**Tech Stack:** Vue 3, WebAudio API (OscillatorNode + GainNode), lucide-vue-next

---

## File Map

| File | Action | Responsibility |
|------|--------|---------------|
| `frontend/src/lib/metronome.js` | Create | Global `metronomeEnabled` ref + `playClick` helper |
| `frontend/src/composables/useSequencer.js` | Modify | Import metronome, call `playClick` in `scheduleStep` |
| `frontend/src/composables/useLibraryPlayer.js` | Modify | Import metronome, call `playClick` in `scheduleStep` |
| `frontend/src/pages/EditorPage.vue` | Modify | Add metronome toggle button in controls bar |
| `frontend/src/components/MiniPlayer.vue` | Modify | Add metronome toggle button next to play/stop |

---

### Task 1: Create `lib/metronome.js`

**Files:**
- Create: `frontend/src/lib/metronome.js`

- [ ] **Step 1: Create the module**

```js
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
```

- [ ] **Step 2: Verify the file exists**

```bash
cat frontend/src/lib/metronome.js
```

Expected: file content printed, no errors.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/lib/metronome.js
git commit -m "feat: add metronome module with global toggle and playClick helper"
```

---

### Task 2: Wire metronome into `useSequencer`

**Files:**
- Modify: `frontend/src/composables/useSequencer.js`

The `scheduleStep` function in `useSequencer` has access to `audioContext.value` and schedules sounds at `time`. The `stepMap` entries have `localIndex` (0 = first step of a beat) and `beatIndex` (0 = first beat of bar). Beat boundary = `step.localIndex === 0`. Downbeat = `step.localIndex === 0 && step.beatIndex === 0`.

- [ ] **Step 1: Import metronome at top of file**

Add after the existing imports:

```js
import { metronomeEnabled, playClick } from '../lib/metronome'
```

- [ ] **Step 2: Call `playClick` in `scheduleStep`**

In `scheduleStep`, after the loop that plays drum sounds, add:

```js
  if (metronomeEnabled.value && step.localIndex === 0) {
    playClick(audioContext.value, time, step.beatIndex === 0)
  }
```

The full updated `scheduleStep` function should look like:

```js
  function scheduleStep(time) {
    const step = stepMap.value[playheadStep.value]
    if (!step) {
      return
    }

    for (const [trackId, cells] of Object.entries(pattern.value.tracks)) {
      if (mutedTracks.value.has(trackId)) continue
      const value = cells[step.index]
      if (value > 0) {
        playSound(trackId, time, value === 2 ? 1 : 0.72)
      }
    }

    if (metronomeEnabled.value && step.localIndex === 0) {
      playClick(audioContext.value, time, step.beatIndex === 0)
    }

    const delay = Math.max(time - audioContext.value.currentTime, 0) * 1000
    window.setTimeout(() => {
      if (isPlaying.value) {
        currentStep.value = step.index
      }
    }, delay)
  }
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/composables/useSequencer.js
git commit -m "feat: wire metronome clicks into editor sequencer"
```

---

### Task 3: Wire metronome into `useLibraryPlayer`

**Files:**
- Modify: `frontend/src/composables/useLibraryPlayer.js`

The library player's `scheduleStep` uses the module-level `audioContext` (not a ref). Same beat detection logic applies.

- [ ] **Step 1: Import metronome at top of file**

Add after the existing imports:

```js
import { metronomeEnabled, playClick } from '../lib/metronome'
```

- [ ] **Step 2: Call `playClick` in `scheduleStep`**

In `scheduleStep`, after the loop that plays drum sounds, add:

```js
  if (metronomeEnabled.value && step.localIndex === 0) {
    playClick(audioContext, time, step.beatIndex === 0)
  }
```

The full updated `scheduleStep` function:

```js
function scheduleStep(time) {
  if (!activePattern) return
  const stepMap = getStepMapForPattern(activePattern)
  const step = stepMap[playheadStep]
  if (!step) return

  for (const [trackId, cells] of Object.entries(activePattern.tracks)) {
    const value = cells[step.index]
    if (value > 0) playSound(trackId, time, value === 2 ? 1 : 0.72)
  }

  if (metronomeEnabled.value && step.localIndex === 0) {
    playClick(audioContext, time, step.beatIndex === 0)
  }

  const delay = Math.max(time - audioContext.currentTime, 0) * 1000
  window.setTimeout(() => {
    if (playingPath.value) currentStep.value = step.index
  }, delay)
}
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/composables/useLibraryPlayer.js
git commit -m "feat: wire metronome clicks into library player"
```

---

### Task 4: Add toggle button to `EditorPage.vue`

**Files:**
- Modify: `frontend/src/pages/EditorPage.vue`

The controls bar is in the `<template>` section. The existing import line is:
```js
import { Download, Play, Square } from 'lucide-vue-next'
```
Add `Drum` to that import. Also import `metronomeEnabled` from `lib/metronome`.

- [ ] **Step 1: Update imports in `<script setup>`**

```js
import { Download, Drum, Play, Square } from 'lucide-vue-next'
import { metronomeEnabled } from '../lib/metronome'
```

- [ ] **Step 2: Add toggle button in controls bar**

In the controls bar `<div class="flex flex-wrap items-center gap-2">`, add after the redo button and before the BPM label:

```html
<!-- Metronome -->
<button
  type="button"
  class="flex h-9 w-9 items-center justify-center border border-black/15 text-sm font-semibold hover:bg-black hover:text-white"
  :class="metronomeEnabled ? 'bg-ink text-white' : 'bg-white'"
  title="Toggle metronome"
  @click="metronomeEnabled = !metronomeEnabled"
><Drum class="w-4 h-4" /></button>
```

- [ ] **Step 3: Verify in browser**

Open the editor (e.g. `http://localhost:5173/edit/some-pattern`). The metronome button should appear between redo and BPM. Clicking it should toggle its active state (dark background). Playing the pattern with metronome on should produce clicks on each beat.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/pages/EditorPage.vue
git commit -m "feat: add metronome toggle button to editor controls bar"
```

---

### Task 5: Add toggle button to `MiniPlayer.vue`

**Files:**
- Modify: `frontend/src/components/MiniPlayer.vue`

The MiniPlayer has a play/stop button and a mini grid. Add the metronome toggle next to the play button.

- [ ] **Step 1: Update imports in `<script setup>`**

```js
import { Drum, Play, Square } from 'lucide-vue-next'
import { metronomeEnabled } from '../lib/metronome'
```

- [ ] **Step 2: Add toggle button next to play/stop**

In the template, after the play/stop button:

```html
<!-- Metronome toggle -->
<button
  type="button"
  class="flex h-8 w-8 shrink-0 items-center justify-center border border-black/15 hover:bg-black hover:text-white"
  :class="metronomeEnabled ? 'bg-ink text-white' : 'bg-white'"
  title="Toggle metronome"
  @click.stop="metronomeEnabled = !metronomeEnabled"
><Drum class="w-3.5 h-3.5" /></button>
```

- [ ] **Step 3: Verify in browser**

Open the library page. The metronome button should appear next to each pattern's play button. Toggling it in the library should also toggle it in the editor (shared global state). Playing a pattern with metronome on should produce clicks.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/MiniPlayer.vue
git commit -m "feat: add metronome toggle button to library mini player"
```

---

### Task 6: Rebuild and smoke test

- [ ] **Step 1: Rebuild Docker**

```bash
docker compose build frontend && docker compose up -d
```

Expected: build completes with no errors.

- [ ] **Step 2: Smoke test**

1. Open library — metronome button visible next to each play button
2. Enable metronome, play a pattern — hear high click on beat 1, lower clicks on beats 2/3/4
3. Open editor — metronome button is already toggled on (shared state persisted in localStorage)
4. Play pattern in editor — same click behavior
5. Disable metronome in editor — clicks stop; library player also has it off
6. Reload page — metronome state restored from localStorage

- [ ] **Step 3: Final commit if any fixes needed**

```bash
git add -p
git commit -m "fix: metronome smoke test fixes"
```
