re<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Copy, Download, Folder, FolderInput, Pencil, Star, Upload, X } from 'lucide-vue-next'
import FolderPickerModal from '../components/FolderPickerModal.vue'
import MiniPlayer from '../components/MiniPlayer.vue'
import { api } from '../lib/api'
import { libraryBpm, libraryBpmEnabled } from '../lib/libraryBpm'
import { parseMidiFile } from '../lib/midi'
import { createEmptyPattern, normalizePattern } from '../lib/patterns'

const favorites = ref([])

function isFavorite(folderPath) {
  return favorites.value.includes(folderPath)
}

async function toggleFavorite(folderPath) {
  if (isFavorite(folderPath)) {
    favorites.value = favorites.value.filter((p) => p !== folderPath)
    await api.removeFavorite(folderPath)
  } else {
    favorites.value.push(folderPath)
    await api.addFavorite(folderPath)
  }
}

const router = useRouter()
const route = useRoute()

const currentFolder = computed(() =>
  route.params.folderPath
    ? (Array.isArray(route.params.folderPath)
        ? route.params.folderPath.join('/')
        : route.params.folderPath)
    : ''
)

const allPatterns = ref([])
const allFolders = ref([])
const loading = ref(false)
const statusMessage = ref('')

onMounted(fetchLibrary)
watch(currentFolder, fetchLibrary)

async function fetchLibrary() {
  loading.value = true
  statusMessage.value = ''
  try {
    const data = await api.getLibrary()
    allPatterns.value = data.patterns.map(normalizePattern)
    allFolders.value = data.folders
    favorites.value = data.favorites
  } catch (e) {
    statusMessage.value = e.message
  } finally {
    loading.value = false
  }
}

// Direct children of currentFolder
const childFolders = computed(() => {
  const prefix = currentFolder.value ? currentFolder.value + '/' : ''
  const seen = new Set()
  const result = []
  for (const f of allFolders.value) {
    if (!f.startsWith(prefix)) continue
    const rest = f.slice(prefix.length)
    const name = rest.split('/')[0]
    if (!seen.has(name)) { seen.add(name); result.push(name) }
  }
  // Also collect implicit folders from pattern paths
  for (const p of allPatterns.value) {
    if (!p.path.startsWith(prefix)) continue
    const rest = p.path.slice(prefix.length)
    const parts = rest.split('/')
    if (parts.length > 1) {
      const name = parts[0]
      if (!seen.has(name)) { seen.add(name); result.push(name) }
    }
  }
  return result.sort()
})

const childPatterns = computed(() => {
  const prefix = currentFolder.value ? currentFolder.value + '/' : ''
  return allPatterns.value.filter((p) => {
    const rest = p.path.slice(prefix.length)
    return p.path.startsWith(prefix) && !rest.includes('/')
  })
})

const allFolderOptions = computed(() => {
  const seen = new Set()
  for (const f of allFolders.value) seen.add(f)
  for (const p of allPatterns.value) {
    const parts = p.path.split('/')
    for (let i = 1; i < parts.length; i++) {
      seen.add(parts.slice(0, i).join('/'))
    }
  }
  return ['', ...Array.from(seen).sort()]
})

const breadcrumbs = computed(() => {
  if (!currentFolder.value) return []
  return currentFolder.value.split('/')
})

function navigateToFolder(index) {
  // index = -1 means root
  if (index < 0) return router.push('/')
  const path = breadcrumbs.value.slice(0, index + 1).join('/')
  router.push(`/folder/${path}`)
}

function openFolder(name) {
  const path = currentFolder.value ? `${currentFolder.value}/${name}` : name
  router.push(`/folder/${path}`)
}

function openPattern(pattern) {
  router.push(`/edit/${pattern.path}`)
}

// Inline new folder
const addingFolder = ref(false)
const newFolderName = ref('')
const folderInputRef = ref(null)

async function startAddFolder() {
  addingFolder.value = true
  newFolderName.value = ''
  await nextTick()
  folderInputRef.value?.focus()
}

async function commitAddFolder() {
  const name = newFolderName.value.trim().replace(/\//g, '')
  addingFolder.value = false
  if (!name) return
  const path = currentFolder.value ? `${currentFolder.value}/${name}` : name
  try {
    await api.createFolder(path)
    await fetchLibrary()
  } catch (e) {
    statusMessage.value = e.message
  }
}

// Inline new pattern
const addingPattern = ref(false)
const newPatternName = ref('')
const patternInputRef = ref(null)

async function startAddPattern() {
  addingPattern.value = true
  newPatternName.value = ''
  await nextTick()
  patternInputRef.value?.focus()
}

async function commitAddPattern() {
  const name = newPatternName.value.trim().replace(/\//g, '')
  addingPattern.value = false
  if (!name) return
  const path = currentFolder.value ? `${currentFolder.value}/${name}` : name
  const empty = createEmptyPattern(60, 4, 4)
  try {
    await api.createPattern(path, {
      bpm: empty.bpm,
      steps: empty.steps,
      beats_per_bar: empty.beatsPerBar,
      beat_unit: empty.beatUnit,
      beat_subdivisions: [...empty.beatSubdivisions],
      tracks: empty.tracks,
    })
    router.push(`/edit/${path}`)
  } catch (e) {
    statusMessage.value = e.message
  }
}

const renamingPath = ref(null)
const renameValue = ref('')
const renameInputRef = ref(null)

async function startRename(pattern) {
  renamingPath.value = pattern.path
  renameValue.value = pattern.path.split('/').pop()
  await nextTick()
  const el = Array.isArray(renameInputRef.value) ? renameInputRef.value[0] : renameInputRef.value
  el?.focus()
  el?.select()
}

async function commitRename(pattern) {
  const name = renameValue.value.trim().replace(/\//g, '')
  renamingPath.value = null
  if (!name || name === pattern.path.split('/').pop()) return
  const folder = pattern.path.split('/').slice(0, -1).join('/')
  const newPath = folder ? `${folder}/${name}` : name
  try {
    await api.movePattern(pattern.path, newPath)
    await fetchLibrary()
  } catch (e) {
    statusMessage.value = e.message
  }
}

const confirmDeletePath = ref(null)

const duplicatingPath = ref(null)
const duplicateName = ref('')
const duplicateInputRef = ref(null)

async function startDuplicate(pattern) {
  duplicatingPath.value = pattern.path
  duplicateName.value = pattern.path.split('/').pop() + '-copy'
  await nextTick()
  duplicateInputRef.value?.focus()
  duplicateInputRef.value?.select()
}

async function commitDuplicate(sourcePattern) {
  const name = duplicateName.value.trim().replace(/\//g, '')
  duplicatingPath.value = null
  if (!name) return
  const folder = sourcePattern.path.split('/').slice(0, -1).join('/')
  const newPath = folder ? `${folder}/${name}` : name
  try {
    await api.createPattern(newPath, {
      bpm: sourcePattern.bpm,
      steps: sourcePattern.steps,
      beats_per_bar: sourcePattern.beatsPerBar,
      beat_unit: sourcePattern.beatUnit,
      beat_subdivisions: [...sourcePattern.beatSubdivisions],
      tracks: sourcePattern.tracks,
    })
    await fetchLibrary()
  } catch (e) {
    statusMessage.value = e.message
  }
}

// Folder picker modal
const folderPickerOpen = ref(false)
const folderPickerTargetPaths = ref([]) // one or more paths being moved

function openMoveModal(paths) {
  folderPickerTargetPaths.value = paths
  folderPickerOpen.value = true
}

async function onFolderSelected(targetFolder) {
  folderPickerOpen.value = false
  for (const path of folderPickerTargetPaths.value) {
    const name = path.split('/').pop()
    const newPath = targetFolder ? `${targetFolder}/${name}` : name
    if (newPath === path) continue
    try {
      await api.movePattern(path, newPath)
    } catch (e) {
      statusMessage.value = e.message
    }
  }
  selectedPaths.value = new Set()
  await fetchLibrary()
}

// Selection
const selectedPaths = ref(new Set())

function toggleSelect(path) {
  const next = new Set(selectedPaths.value)
  if (next.has(path)) next.delete(path)
  else next.add(path)
  selectedPaths.value = next
}

// Bulk actions dropdown
const bulkDropdownOpen = ref(false)
const bulkConfirmDelete = ref(false)

async function bulkDelete() {
  bulkDropdownOpen.value = false
  bulkConfirmDelete.value = false
  for (const path of selectedPaths.value) {
    try {
      await api.deletePattern(path)
    } catch (e) {
      statusMessage.value = e.message
    }
  }
  selectedPaths.value = new Set()
  await fetchLibrary()
}

const midiFileInput = ref(null)

async function importMidi(file) {
  try {
    const parsed = await parseMidiFile(file)
    const path = currentFolder.value ? `${currentFolder.value}/${parsed.name}` : parsed.name
    await api.createPattern(path, {
      bpm: parsed.bpm,
      steps: parsed.steps,
      beats_per_bar: parsed.beatsPerBar,
      beat_unit: parsed.beatUnit,
      beat_subdivisions: parsed.beatSubdivisions,
      tracks: parsed.tracks,
    })
    router.push(`/edit/${path}`)
  } catch (e) {
    statusMessage.value = e.message
  }
}

function handleMidiFileChange(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (file) importMidi(file)
}


function downloadPatternJson(pattern) {
  const name = pattern.path.split('/').pop()
  const payload = {
    bpm: pattern.bpm,
    steps: pattern.steps,
    beats_per_bar: pattern.beatsPerBar,
    beat_unit: pattern.beatUnit,
    beat_subdivisions: [...pattern.beatSubdivisions],
    tracks: pattern.tracks,
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}.json`
  a.click()
  URL.revokeObjectURL(url)
}

async function deletePattern(path) {
  try {
    await api.deletePattern(path)
    await fetchLibrary()
  } catch (e) {
    statusMessage.value = e.message
  }
}

async function deleteFolder(name) {
  const path = currentFolder.value ? `${currentFolder.value}/${name}` : name
  try {
    await api.deleteFolder(path)
    await fetchLibrary()
  } catch (e) {
    statusMessage.value = e.message
  }
}

const renamingFolder = ref(null)
const renameFolderValue = ref('')
const renameFolderInputRef = ref(null)

async function startRenameFolder(name) {
  renamingFolder.value = name
  renameFolderValue.value = name
  await nextTick()
  const el = Array.isArray(renameFolderInputRef.value) ? renameFolderInputRef.value[0] : renameFolderInputRef.value
  el?.focus()
  el?.select()
}

async function commitRenameFolder(name) {
  const newName = renameFolderValue.value.trim().replace(/\//g, '')
  renamingFolder.value = null
  if (!newName || newName === name) return
  const oldPath = currentFolder.value ? `${currentFolder.value}/${name}` : name
  const newPath = currentFolder.value ? `${currentFolder.value}/${newName}` : newName
  try {
    await api.moveFolder(oldPath, newPath)
    await fetchLibrary()
  } catch (e) {
    statusMessage.value = e.message
  }
}
</script>

<template>
  <div class="py-6">
    <!-- Breadcrumb -->
    <div class="mb-4 flex items-center gap-1 text-sm">
      <button
        class="hover:text-black"
        :class="!currentFolder ? 'font-semibold text-black' : 'text-black/50'"
        @click="router.push('/')"
      >Library</button>
      <template v-for="(seg, i) in breadcrumbs" :key="i">
        <span class="text-black/30">/</span>
        <button
          class="hover:text-black"
          :class="i === breadcrumbs.length - 1 ? 'font-semibold text-black' : 'text-black/50'"
          @click="navigateToFolder(i)"
        >{{ seg }}</button>
      </template>
      <button
        v-if="currentFolder"
        type="button"
        class="ml-1 leading-none transition"
        :class="isFavorite(currentFolder) ? 'text-amber-500' : 'text-black/20 hover:text-amber-400'"
        :title="isFavorite(currentFolder) ? 'Remove from favorites' : 'Add to favorites'"
        @click="toggleFavorite(currentFolder)"
      ><Star class="w-4 h-4" :fill="isFavorite(currentFolder) ? 'currentColor' : 'none'" /></button>
      <div class="ml-auto flex items-center gap-2">
        <!-- Bulk actions -->
        <div v-if="selectedPaths.size > 0" class="relative">
          <button
            type="button"
            class="border border-black/15 bg-white px-3 py-1 text-sm font-semibold hover:bg-black hover:text-white"
            @click="bulkDropdownOpen = !bulkDropdownOpen; bulkConfirmDelete = false"
          >{{ selectedPaths.size }} selected ▾</button>
          <div v-if="bulkDropdownOpen" class="absolute left-0 top-full z-20 mt-1 w-44 border border-black/15 bg-white shadow-lg">
            <button
              type="button"
              class="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-canvas"
              @click="bulkDropdownOpen = false; openMoveModal(Array.from(selectedPaths))"
            ><FolderInput class="w-4 h-4" /> Move to folder</button>
            <div v-if="!bulkConfirmDelete">
              <button
                type="button"
                class="flex w-full items-center gap-2 px-3 py-2 text-sm text-rust hover:bg-canvas"
                @click="bulkConfirmDelete = true"
              ><X class="w-4 h-4" /> Delete</button>
            </div>
            <div v-else class="px-3 py-2 text-sm">
              <p class="mb-2 text-black/70">Delete {{ selectedPaths.size }} patterns?</p>
              <div class="flex gap-2">
                <button type="button" class="border border-black/15 px-2 py-0.5 text-xs hover:bg-black/5" @click="bulkConfirmDelete = false">Cancel</button>
                <button type="button" class="border border-rust bg-rust px-2 py-0.5 text-xs text-white hover:bg-rust/80" @click="bulkDelete">Confirm</button>
              </div>
            </div>
          </div>
        </div>
        <button
          type="button"
          class="border border-black/15 bg-white px-3 py-1 text-sm font-semibold hover:bg-black hover:text-white"
          @click="startAddPattern"
        >+ Pattern</button>
        <button
          type="button"
          class="border border-black/15 bg-white px-3 py-1 text-sm font-semibold hover:bg-black hover:text-white"
          @click="startAddFolder"
        >+ Folder</button>
        <button
          type="button"
          class="flex items-center gap-1 border border-black/15 bg-white px-3 py-1 text-sm font-semibold hover:bg-black hover:text-white"
          title="Import MIDI"
          @click="midiFileInput.click()"
        ><Upload class="w-4 h-4" /> MIDI</button>
        <input ref="midiFileInput" type="file" accept=".mid,.midi" class="hidden" @change="handleMidiFileChange" />
        <div class="w-px h-4 bg-black/15"></div>
        <button
          type="button"
          class="border border-black/15 px-3 py-1 text-sm font-semibold uppercase tracking-[0.14em] transition"
          :class="libraryBpmEnabled ? 'bg-ink text-white' : 'bg-white text-black/40 hover:bg-black/5'"
          title="Toggle library BPM override"
          @click="libraryBpmEnabled = !libraryBpmEnabled"
        >BPM</button>
        <input
          v-model.number="libraryBpm"
          type="number"
          min="40"
          max="200"
          class="w-16 border border-black/15 bg-white px-2 py-1 text-sm tabular-nums outline-none"
          :class="libraryBpmEnabled ? 'text-black' : 'opacity-40'"
          :disabled="!libraryBpmEnabled"
        />
      </div>
    </div>

    <div v-if="loading" class="text-sm text-black/50 py-4">Loading…</div>

    <div v-else>
      <!-- Folders -->
      <div v-if="childFolders.length || addingFolder" class="flex flex-col gap-2 mb-2">
        <div
          v-for="name in childFolders"
          :key="name"
          class="group flex items-center gap-3 border border-black/10 bg-white px-5 py-4 shadow-panel"
          :class="renamingFolder === name ? '' : 'cursor-pointer hover:bg-canvas select-none'"
          @click="renamingFolder !== name && openFolder(name)"
        >
          <Folder class="w-6 h-6 shrink-0" />
          <input
            v-if="renamingFolder === name"
            ref="renameFolderInputRef"
            v-model="renameFolderValue"
            class="flex-1 border border-black/20 bg-canvas px-2 py-0.5 text-base font-semibold outline-none"
            @keydown.enter="commitRenameFolder(name)"
            @keydown.esc="renamingFolder = null"
            @blur="renamingFolder = null"
            @click.stop
          />
          <span v-else class="flex items-center gap-1 flex-1">
            <span class="text-base font-semibold">{{ name }}</span>
            <button type="button" class="opacity-0 group-hover:opacity-100 text-black/30 hover:text-black" title="Rename" @click.stop="startRenameFolder(name)"><Pencil class="w-4 h-4" /></button>
          </span>
          <button
            type="button"
            class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm opacity-0 group-hover:opacity-100 hover:bg-black hover:text-white"
            :class="isFavorite(currentFolder ? `${currentFolder}/${name}` : name) ? '!opacity-100 text-amber-500 border-amber-300' : ''"
            :title="isFavorite(currentFolder ? `${currentFolder}/${name}` : name) ? 'Remove from favorites' : 'Add to favorites'"
            @click.stop="toggleFavorite(currentFolder ? `${currentFolder}/${name}` : name)"
          ><Star class="w-4 h-4" :fill="isFavorite(currentFolder ? `${currentFolder}/${name}` : name) ? 'currentColor' : 'none'" /></button>
          <button
            type="button"
            class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm opacity-0 group-hover:opacity-100 hover:bg-rust hover:text-white"
            title="Delete folder"
            @click.stop="deleteFolder(name)"
          ><X class="w-4 h-4" /></button>
        </div>
        <!-- Inline: new folder input -->
        <div v-if="addingFolder" class="flex items-center gap-3 border border-black/10 bg-white px-4 py-3 shadow-panel">
          <Folder class="w-5 h-5 shrink-0" />
          <input
            ref="folderInputRef"
            v-model="newFolderName"
            class="flex-1 bg-transparent outline-none text-sm"
            placeholder="folder-name"
            @keydown.enter="commitAddFolder"
            @keydown.esc="addingFolder = false"
            @blur="commitAddFolder"
          />
        </div>
      </div>

      <!-- Patterns -->
      <div class="flex flex-col gap-2">
        <div
          v-for="pattern in childPatterns"
          :key="pattern.path"
          class="group border border-black/10 bg-white px-4 py-4 hover:bg-canvas/60 shadow-panel cursor-pointer"
          @click="openPattern(pattern)"
        >
          <div class="flex items-center gap-2 mb-2">
            <input
              v-if="renamingPath === pattern.path"
              ref="renameInputRef"
              v-model="renameValue"
              class="border border-black/20 bg-canvas px-2 py-0.5 text-sm font-semibold outline-none"
              @click.stop
              @keydown.enter="commitRename(pattern)"
              @keydown.esc="renamingPath = null"
              @blur="renamingPath = null"
            />
            <span v-else class="flex items-center gap-1">
              <span class="text-sm font-semibold">{{ pattern.path.split('/').pop() }}</span>
              <button type="button" class="opacity-0 group-hover:opacity-100 text-black/30 hover:text-black" title="Rename" @click.stop="startRename(pattern)"><Pencil class="w-4 h-4" /></button>
            </span>
            <span class="flex-1"></span>
            <p class="text-xs text-black/40 shrink-0">{{ pattern.bpm }} BPM · {{ pattern.steps }} steps</p>
            <div class="flex items-center gap-1 shrink-0" @click.stop>
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
                title="Duplicate"
                @click="startDuplicate(pattern)"
              ><Copy class="w-4 h-4" /></button>
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
                title="Move to folder"
                @click="openMoveModal([pattern.path])"
              ><FolderInput class="w-4 h-4" /></button>
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
                title="Download JSON"
                @click="downloadPatternJson(pattern)"
              ><Download class="w-4 h-4" /></button>
              <template v-if="confirmDeletePath === pattern.path">
                <button type="button" class="flex h-7 items-center px-2 border border-black/15 bg-white text-xs hover:bg-black/5" @click="confirmDeletePath = null">Cancel</button>
                <button type="button" class="flex h-7 items-center px-2 border border-rust bg-rust text-xs text-white hover:bg-rust/80" @click="deletePattern(pattern.path); confirmDeletePath = null">Delete</button>
              </template>
              <button
                v-else
                type="button"
                class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-rust hover:text-white"
                title="Delete"
                @click="confirmDeletePath = pattern.path"
              ><X class="w-4 h-4" /></button>
              <input
                type="checkbox"
                :checked="selectedPaths.has(pattern.path)"
                class="ml-1 h-4 w-4 shrink-0 cursor-pointer"
                @click.stop="toggleSelect(pattern.path)"
              />
            </div>
          </div>
          <!-- Inline duplicate rename -->
          <div v-if="duplicatingPath === pattern.path" class="mb-2 flex items-center gap-2" @click.stop>
            <input
              ref="duplicateInputRef"
              v-model="duplicateName"
              class="flex-1 border border-black/20 bg-canvas px-2 py-1 text-sm outline-none"
              placeholder="new-pattern-name"
              @keydown.enter="commitDuplicate(pattern)"
              @keydown.esc="duplicatingPath = null"
              @blur="commitDuplicate(pattern)"
            />
          </div>
          <MiniPlayer :pattern="pattern" />
        </div>

        <!-- Inline: new pattern input -->
        <div v-if="addingPattern" class="border border-black/10 bg-white px-4 py-3 shadow-panel">
          <input
            ref="patternInputRef"
            v-model="newPatternName"
            class="w-full bg-transparent outline-none text-sm"
            placeholder="pattern-name"
            @keydown.enter="commitAddPattern"
            @keydown.esc="addingPattern = false"
            @blur="commitAddPattern"
          />
        </div>

        <!-- Empty state -->
        <div
          v-if="!childFolders.length && !childPatterns.length && !addingFolder && !addingPattern"
          class="border border-black/10 bg-white px-4 py-6 text-sm text-black/40 text-center shadow-panel"
        >Empty folder</div>

      </div>

      <!-- Favorites -->
      <div v-if="favorites.length" class="mt-6">
        <p class="mb-2 text-xs uppercase tracking-[0.18em] text-black/40">Favorites</p>
        <div class="flex flex-col gap-2">
          <div
            v-for="path in favorites.slice().sort()"
            :key="path"
            class="group flex items-center gap-3 border border-black/10 bg-white px-4 py-3 cursor-pointer hover:bg-canvas select-none shadow-panel"
            @click="router.push(`/folder/${path}`)"
          >
            <Folder class="w-5 h-5 shrink-0" />
            <span class="text-sm font-semibold flex-1">{{ path }}</span>
            <button
              type="button"
              class="flex h-7 w-7 items-center justify-center border border-amber-300 bg-white text-sm text-amber-500 opacity-0 group-hover:opacity-100 hover:bg-amber-500 hover:text-white"
              title="Remove from favorites"
              @click.stop="toggleFavorite(path)"
            ><Star class="w-4 h-4" fill="currentColor" /></button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="statusMessage" class="mt-3 text-sm text-black/60">{{ statusMessage }}</div>
  </div>

  <FolderPickerModal
    v-if="folderPickerOpen"
    :folders="allFolderOptions.filter(f => f !== '')"
    @select="onFolderSelected"
    @cancel="folderPickerOpen = false"
  />
</template>
