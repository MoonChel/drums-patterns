<script setup>
defineProps({
  node: { type: Object, required: true },    // { folders: {name: node}, patterns: [] }
  collapsed: { type: Object, required: true }, // Set of collapsed node keys
  nodeKey: { type: String, required: true },   // path prefix for this node
  depth: { type: Number, default: 0 },
})

const emit = defineEmits(['toggle', 'open', 'delete'])

function patternDisplayName(path) {
  return path.split('/').pop()
}
</script>

<template>
  <div>
    <!-- Folders -->
    <template v-for="(child, folderName) in node.folders" :key="folderName">
      <div
        class="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-canvas select-none border-b border-black/5"
        :style="{ paddingLeft: `${12 + depth * 16}px` }"
        @click="emit('toggle', nodeKey ? `${nodeKey}/${folderName}` : folderName)"
      >
        <span class="text-black/40 text-xs w-3 shrink-0">{{ collapsed.has(nodeKey ? `${nodeKey}/${folderName}` : folderName) ? '▶' : '▼' }}</span>
        <span class="text-sm font-semibold">{{ folderName }}</span>
        <span class="text-xs text-black/40 ml-auto">{{ Object.keys(child.folders).length + child.patterns.length }}</span>
      </div>
      <div v-if="!collapsed.has(nodeKey ? `${nodeKey}/${folderName}` : folderName)">
        <TreeNode
          :node="child"
          :collapsed="collapsed"
          :node-key="nodeKey ? `${nodeKey}/${folderName}` : folderName"
          :depth="depth + 1"
          @toggle="emit('toggle', $event)"
          @open="emit('open', $event)"
          @delete="emit('delete', $event)"
        />
      </div>
    </template>

    <!-- Patterns -->
    <div
      v-for="pattern in node.patterns"
      :key="pattern.path"
      class="flex items-center gap-3 px-3 py-2 border-b border-black/5 hover:bg-canvas/60"
      :style="{ paddingLeft: `${12 + depth * 16}px` }"
    >
      <div class="min-w-0 flex-1">
        <p class="text-sm font-semibold truncate">{{ patternDisplayName(pattern.path) }}</p>
        <p class="text-xs text-black/50">{{ pattern.name }} · {{ pattern.bpm }} BPM · {{ pattern.steps }} steps</p>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button
          type="button"
          class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
          title="Open in editor"
          @click="emit('open', pattern)"
        >↺</button>
        <button
          type="button"
          class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-rust hover:text-white"
          title="Delete"
          @click="emit('delete', pattern.path)"
        >×</button>
      </div>
    </div>
  </div>
</template>
