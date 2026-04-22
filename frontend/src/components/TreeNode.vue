<script setup>
import { nextTick, ref } from 'vue'
import { ChevronDown, ChevronRight, Pencil, X } from 'lucide-vue-next'
import MiniPlayer from './MiniPlayer.vue'

const props = defineProps({
  node: { type: Object, required: true },
  collapsed: { type: Object, required: true },
  nodeKey: { type: String, required: true },
  depth: { type: Number, default: 0 },
})

const emit = defineEmits(['toggle', 'open', 'delete-pattern', 'delete-folder', 'create-pattern', 'create-folder'])

const addingFolder = ref(false)
const newFolderName = ref('')
const folderInputRef = ref(null)

const addingPattern = ref(false)
const newPatternName = ref('')
const patternInputRef = ref(null)

async function startAddFolder() {
  addingFolder.value = true
  newFolderName.value = ''
  await nextTick()
  folderInputRef.value?.focus()
}

function commitAddFolder() {
  const name = newFolderName.value.trim().replace(/\//g, '')
  addingFolder.value = false
  if (!name) return
  const path = props.nodeKey ? `${props.nodeKey}/${name}` : name
  emit('create-folder', path)
}

async function startAddPattern() {
  addingPattern.value = true
  newPatternName.value = ''
  await nextTick()
  patternInputRef.value?.focus()
}

function commitAddPattern() {
  const name = newPatternName.value.trim().replace(/\//g, '')
  addingPattern.value = false
  if (!name) return
  const path = props.nodeKey ? `${props.nodeKey}/${name}` : name
  emit('create-pattern', path)
}

function folderKey(folderName) {
  return props.nodeKey ? `${props.nodeKey}/${folderName}` : folderName
}

function patternDisplayName(path) {
  return path.split('/').pop()
}
</script>

<template>
  <div>
    <!-- Folders -->
    <template v-for="(child, folderName) in node.folders" :key="folderName">
      <div
        class="flex items-center gap-2 border-b border-black/5 px-3 py-2 cursor-pointer hover:bg-canvas select-none"
        :style="{ paddingLeft: `${12 + depth * 16}px` }"
        @click="emit('toggle', folderKey(folderName))"
      >
        <ChevronRight v-if="collapsed.has(folderKey(folderName))" class="w-3 h-3 shrink-0 text-black/40" />
        <ChevronDown v-else class="w-3 h-3 shrink-0 text-black/40" />
        <span class="text-sm font-semibold flex-1">{{ folderName }}</span>
        <span class="text-xs text-black/40">{{ Object.keys(child.folders).length + child.patterns.length }}</span>
      </div>
      <div v-if="!collapsed.has(folderKey(folderName))">
        <TreeNode
          :node="child"
          :collapsed="collapsed"
          :node-key="folderKey(folderName)"
          :depth="depth + 1"
          @toggle="emit('toggle', $event)"
          @open="emit('open', $event)"
          @delete-pattern="emit('delete-pattern', $event)"
          @delete-folder="emit('delete-folder', $event)"
          @create-pattern="emit('create-pattern', $event)"
          @create-folder="emit('create-folder', $event)"
        />
      </div>
    </template>

    <!-- Patterns -->
    <div
      v-for="pattern in node.patterns"
      :key="pattern.path"
      class="border-b border-black/5 px-3 py-2 hover:bg-canvas/60"
      :style="{ paddingLeft: `${12 + depth * 16}px` }"
    >
      <div class="flex items-center gap-2 mb-1.5">
        <p class="text-sm font-semibold truncate flex-1">{{ patternDisplayName(pattern.path) }}</p>
        <p class="text-xs text-black/40 shrink-0">{{ pattern.bpm }} BPM · {{ pattern.steps }} steps</p>
        <div class="flex items-center gap-1 shrink-0">
          <button
            type="button"
            class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
            title="Open in editor"
            @click="emit('open', pattern)"
          ><Pencil class="w-4 h-4" /></button>
          <button
            type="button"
            class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-rust hover:text-white"
            title="Delete"
            @click="emit('delete-pattern', pattern.path)"
          ><X class="w-4 h-4" /></button>
        </div>
      </div>
      <MiniPlayer :pattern="pattern" />
    </div>

    <!-- Inline: add folder -->
    <div v-if="addingFolder" class="flex items-center gap-2 border-b border-black/5 px-3 py-1.5" :style="{ paddingLeft: `${12 + depth * 16}px` }">
      <ChevronDown class="w-3 h-3 shrink-0 text-black/30" />
      <input
        ref="folderInputRef"
        v-model="newFolderName"
        class="flex-1 border border-black/20 bg-canvas px-2 py-1 text-sm outline-none"
        placeholder="folder-name"
        @keydown.enter="commitAddFolder"
        @keydown.esc="addingFolder = false"
        @blur="commitAddFolder"
      />
    </div>

    <!-- Inline: add pattern -->
    <div v-if="addingPattern" class="flex items-center gap-2 border-b border-black/5 px-3 py-1.5" :style="{ paddingLeft: `${12 + depth * 16}px` }">
      <input
        ref="patternInputRef"
        v-model="newPatternName"
        class="flex-1 border border-black/20 bg-canvas px-2 py-1 text-sm outline-none"
        placeholder="pattern-name"
        @keydown.enter="commitAddPattern"
        @keydown.esc="addingPattern = false"
        @blur="commitAddPattern"
      />
    </div>

    <!-- Bottom add buttons -->
    <div
      class="flex items-center gap-2 border-b border-black/5 px-3 py-1.5"
      :style="{ paddingLeft: `${12 + depth * 16}px` }"
    >
      <button
        type="button"
        class="flex h-7 items-center gap-1 border border-black/10 bg-canvas px-3 text-sm text-black/50 hover:border-black/25 hover:text-black"
        @click="startAddPattern"
      >+ Pattern</button>
      <button
        type="button"
        class="flex h-7 items-center gap-1 border border-black/10 bg-canvas px-3 text-sm text-black/50 hover:border-black/25 hover:text-black"
        @click="startAddFolder"
      >+ Folder</button>
    </div>
  </div>
</template>
