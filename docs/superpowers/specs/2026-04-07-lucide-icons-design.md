# Lucide Icons Migration — Design

**Date:** 2026-04-07

## Overview

Replace all unicode glyph icons across the frontend with `lucide-vue-next` SVG components. Motivation: consistent visual appearance across OS/fonts, and better control over size, color, and hover states via Tailwind.

## Dependency

Add `lucide-vue-next` to `frontend/package.json` dependencies.

```bash
npm install lucide-vue-next
```

## Icon Mapping

| Current glyph | Lucide component | Context |
|---------------|-----------------|---------|
| `✎` | `<Pencil />` | Edit / open in editor |
| `⎘` | `<Copy />` | Duplicate pattern |
| `↓` / `↓ JSON` | `<Download />` | Download JSON |
| `×` | `<X />` | Delete |
| `→` | `<FolderInput />` | Move to folder |
| `★` (inactive) | `<Star />` | Favorite (unfilled) |
| `★` (active) | `<Star />` with `fill="currentColor"` | Favorite (filled, amber) |
| `▶` (play) | `<Play />` | Play button |
| `■` (stop) | `<Square />` | Stop button |
| `▶` (collapsed folder) | `<ChevronRight />` | Folder collapsed indicator |
| `▼` (expanded folder) | `<ChevronDown />` | Folder expanded indicator |
| `📁` | `<Folder />` | Folder card icon |

## Sizing

All icons use `class="w-4 h-4"` (16px). This replaces ad-hoc `text-base`, `text-sm`, `text-lg` sizing on glyphs.

The `<Folder />` icon replaces the `📁` emoji at `text-lg` — switch to `w-5 h-5` to keep similar visual weight.

## Color & Hover

Lucide SVGs use `currentColor` for stroke by default, so all existing Tailwind color classes on parent buttons (`text-black/40`, `text-amber-500`, `hover:text-white`) propagate automatically. No additional color handling needed.

For the filled active-favorite star, add `fill="currentColor"` as a prop on the `<Star />` component when active.

## Files

| File | Icons to replace |
|------|-----------------|
| `frontend/src/pages/LibraryPage.vue` | `★`, `📁`, `×`, `✎`, `⎘`, `→`, `↓` |
| `frontend/src/pages/EditorPage.vue` | `▶`, `■`, `↓ JSON` |
| `frontend/src/components/MiniPlayer.vue` | `▶`, `■` |
| `frontend/src/components/TreeNode.vue` | `▶`, `▼`, `✎`, `×` |

## Scope

- No changes to button styles, layout, or Tailwind classes
- No changes to backend or API
- No global icon registration — per-file imports only
