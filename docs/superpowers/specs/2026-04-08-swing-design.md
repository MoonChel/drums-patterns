# Swing — Design

**Date:** 2026-04-08

## Overview

Add per-pattern swing: a preset subdivision label (8th, 16th, 8th triplet, 16th triplet) combined with a swing amount (50–75%) that shifts every other step within each beat slightly late, giving grooves a shuffled feel.

## Storage

Pattern data is stored as JSON in the `data` TEXT column — no DB migration needed. Two new optional fields added to `PatternData` (backend schema) and `normalizePattern` (frontend):

- `swing_subdivision: str | None` — one of `null`, `'8th'`, `'16th'`, `'8th-triplet'`, `'16th-triplet'`. `null` = straight (no swing).
- `swing_amount: float` — range 0.5–0.75, default 0.5. Ignored when subdivision is null.

Frontend camelCase equivalents: `swingSubdivision`, `swingAmount`.

## Swing Logic

Applied in the scheduler (`useSequencer` and `useLibraryPlayer`) at step scheduling time. No changes to the grid or stored note positions.

For each step, compute an offset to add to `time`:

```js
function getSwingOffset(step, pattern) {
  if (!pattern.swingSubdivision) return 0
  // Swing applies to every odd localIndex within a beat
  if (step.localIndex % 2 === 0) return 0
  return (pattern.swingAmount - 0.5) * step.duration
}
```

This is intentionally simple: "every other step within a beat gets pushed late by (amount - 50%) × stepDuration." The subdivision label (8th, 16th, etc.) describes the *feel* to the user — it does not change the logic, since the grid resolution is already set by `beatSubdivisions`. It is stored so the user's intent is preserved when reopening a pattern.

**Example:** 4/4, 4 subdivisions per beat, swing amount 67%:
- Steps at `localIndex` 0, 2 play on time
- Steps at `localIndex` 1, 3 play `(0.67 - 0.5) × stepDuration = 0.17 × stepDuration` late

## UI (EditorPage.vue)

In the controls bar, after the metronome button, add two controls:

1. **Subdivision select** — options: `Straight / 8th / 16th / 8th triplet / 16th triplet`. Selecting "Straight" sets `swingSubdivision = null`. Selecting any other option sets it and shows the amount input.

2. **Amount input** — visible only when subdivision ≠ null. Number input, range 50–75, step 1. The UI shows and takes integer values (50–75); internally `swingAmount` is stored as a float (0.5–0.75). On input: `pattern.value.swingAmount = value / 100`. Styled like the BPM input.

Both mutate `pattern.value` directly, triggering autosave via the existing `watch(pattern, scheduleAutosave, { deep: true })`.

## Backend (schemas.py)

Add to `PatternData`:

```python
VALID_SWING_SUBDIVISIONS = {None, '8th', '16th', '8th-triplet', '16th-triplet'}

swing_subdivision: str | None = Field(default=None)
swing_amount: float = Field(default=0.5, ge=0.5, le=0.75)
```

Add validator to reject unknown swing_subdivision values.

## Frontend normalizePattern

Add to the returned object in `normalizePattern`:

```js
swingSubdivision: input?.swingSubdivision ?? input?.swing_subdivision ?? null,
swingAmount: Math.max(0.5, Math.min(0.75, Number(input?.swingAmount ?? input?.swing_amount) || 0.5)),
```

## Frontend createPayload (EditorPage.vue)

Add to `createPayload()`:

```js
swing_subdivision: pattern.value.swingSubdivision,
swing_amount: pattern.value.swingAmount,
```

## Files

| File | Change |
|------|--------|
| `backend/app/schemas.py` | Add `swing_subdivision` and `swing_amount` fields to `PatternData` |
| `frontend/src/lib/patterns.js` | Add swing fields to `normalizePattern` |
| `frontend/src/composables/useSequencer.js` | Apply swing offset in `scheduleStep` |
| `frontend/src/composables/useLibraryPlayer.js` | Apply swing offset in `scheduleStep` |
| `frontend/src/pages/EditorPage.vue` | Add subdivision select + amount input to controls bar; add to `createPayload` |
