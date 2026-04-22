# Move Pattern to Folder — Design

**Date:** 2026-04-07

## Overview

Add a "move to folder" action to each pattern card in the Library page. The user clicks a move button in the existing action row, which expands an inline folder picker below the card. Selecting a folder moves the pattern there immediately.

## UI Changes (LibraryPage.vue only)

### Move button
- Added to the action buttons row alongside edit (✎), duplicate (⎘), download (↓), delete (×)
- Same `flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm` style
- Icon: `→` (or similar arrow glyph)
- Title: "Move to folder"
- Clicking sets `movingPath = pattern.path` (closes any other open picker)
- If already open for this pattern, clicking again closes it

### Folder picker panel
- Renders inline below the pattern card when `movingPath === pattern.path`
- Same structural slot as the duplicate rename row (`mb-2 flex items-center gap-2`)
- Content: a scrollable list of folder options
  - **"/ (root)"** — moves pattern to root (no folder prefix)
  - All folders from `allFolders` combined with implicit folders derived from all pattern paths (full list, not just children of current folder)
  - Folders are sorted alphabetically
  - The pattern's current folder is shown greyed out and non-clickable (already there)
- Clicking a folder option:
  1. Closes the picker (`movingPath = null`)
  2. Calls `api.movePattern(pattern.path, newPath)` where `newPath = folder ? folder/name : name`
  3. Calls `fetchLibrary()` to refresh
  4. Sets `statusMessage` on error

## State

One new ref in `<script setup>`:
```js
const movingPath = ref(null)
```

No other state needed. The full folder list is already available via `allFolders` and `allPatterns`.

## Helper

A computed `allFolderOptions` that derives the complete flat list of unique folder paths from both `allFolders` and implicit folders in `allPatterns`:

```js
const allFolderOptions = computed(() => {
  const seen = new Set()
  for (const f of allFolders.value) seen.add(f)
  for (const p of allPatterns.value) {
    const parts = p.path.split('/')
    for (let i = 1; i < parts.length; i++) {
      seen.add(parts.slice(0, i).join('/'))
    }
  }
  return ['', ...Array.from(seen).sort()]  // '' = root
})
```

## Backend

No changes needed. `api.movePattern(path, newPath)` calls `POST /api/patterns/{path}/move` which already handles path conflicts and returns the updated pattern.

## Error handling

Errors from `api.movePattern` are caught and displayed in the existing `statusMessage` ref.

## Scope

- Changes only to `frontend/src/pages/LibraryPage.vue`
- No changes to backend, API client, router, or other components
