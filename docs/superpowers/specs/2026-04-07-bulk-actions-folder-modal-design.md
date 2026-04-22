# Bulk Actions + Folder Picker Modal — Design

**Date:** 2026-04-07

## Overview

Two related changes:
1. Pattern selection with bulk "Move to folder" and "Delete" actions
2. Folder picker modal (replaces the inline folder picker for single-pattern move too)

## FolderPickerModal.vue (new component)

A centered modal overlay used for both single and bulk move.

**Props:**
- `folders: string[]` — full flat list of all folder paths (from `allFolderOptions`)

**Emits:**
- `select(folderPath: string)` — user confirmed a folder (empty string = root)
- `cancel()` — user dismissed

**UI:**
- Full-screen semi-transparent backdrop (`fixed inset-0 bg-black/40 z-50`)
- Centered white panel (`max-w-sm w-full`)
- Title: "Move to folder"
- Breadcrumb showing current level (root = "Library"); each segment clickable to navigate up
- List of folders at the current level, each a clickable row that navigates into it
- "Move here" button — confirms selection of current level (path = current breadcrumb)
- "Cancel" button

**Navigation logic:**
- `currentPath` ref (string, starts as `''` = root)
- Child folders at current level = folders that start with `currentPath + '/'` (or all top-level if root), with only one more segment
- Clicking a folder row sets `currentPath` to that folder's full path
- Breadcrumb segments navigate back by slicing `currentPath`
- "Move here" emits `select(currentPath)`

## Selection (LibraryPage.vue)

**State:**
- `selectedPaths` ref: `new Set()` — holds selected pattern paths

**Per-pattern checkbox:**
- Left side of each pattern card, visible on hover OR when checked
- `<input type="checkbox">` toggles `selectedPaths`
- Does not interfere with rename (click on name) or any other action

**Toolbar:**
When `selectedPaths.size > 0`, show before the divider:
```
[X selected ▾]  (dropdown)
```
Dropdown items:
- "Move to folder" — opens FolderPickerModal; on confirm calls `api.movePattern` for each selected path, then `fetchLibrary()`, clears selection
- "Delete" — inline confirmation text "Delete X patterns?" with Confirm/Cancel; on confirm calls `api.deletePattern` for each, then `fetchLibrary()`, clears selection

## Single-pattern move (updated)

- Remove `movingPath` ref and inline folder picker template
- The `FolderInput` button opens `FolderPickerModal` with `movingPatternPath` set
- On modal `select`: calls `movePatternTo(pattern, folder)` as before
- On modal `cancel`: clears `movingPatternPath`

## Files

| File | Change |
|------|--------|
| `frontend/src/components/FolderPickerModal.vue` | New component |
| `frontend/src/pages/LibraryPage.vue` | Add selection, bulk actions, replace inline picker with modal |
