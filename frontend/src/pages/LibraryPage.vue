<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import TreeNode from '../components/TreeNode.vue'
import { api } from '../lib/api'
import { normalizePattern } from '../lib/patterns'

const STORAGE_KEY = 'drum-practice-draft'
const router = useRouter()

const patterns = ref([])
const loading = ref(false)
const statusMessage = ref('')

onMounted(fetchPatterns)

async function fetchPatterns() {
  loading.value = true
  try {
    patterns.value = await api.listPatterns()
  } catch (e) {
    statusMessage.value = e.message
  } finally {
    loading.value = false
  }
}

// Build nested tree: { folders: { name: node }, patterns: [PatternRead] }
const tree = computed(() => {
  const root = { folders: {}, patterns: [] }
  for (const item of patterns.value) {
    const parts = item.path.split('/')
    let node = root
    for (const part of parts.slice(0, -1)) {
      if (!node.folders[part]) node.folders[part] = { folders: {}, patterns: [] }
      node = node.folders[part]
    }
    node.patterns.push(item)
  }
  return root
})

const collapsed = ref(new Set())

function toggleCollapse(key) {
  const s = new Set(collapsed.value)
  s.has(key) ? s.delete(key) : s.add(key)
  collapsed.value = s
}

function openPattern(pattern) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizePattern(pattern)))
  router.push('/')
}

async function deletePattern(path) {
  try {
    await api.deletePattern(path)
    await fetchPatterns()
  } catch (e) {
    statusMessage.value = e.message
  }
}
</script>

<template>
  <div class="mx-auto max-w-2xl px-4 py-6">
    <div class="mb-4 flex items-center justify-between">
      <h1 class="font-display text-2xl">Library</h1>
      <span class="text-sm text-black/50">{{ patterns.length }} patterns</span>
    </div>

    <div v-if="loading" class="text-sm text-black/50 py-4">Loading…</div>

    <div v-else-if="!patterns.length" class="border border-black/10 bg-canvas px-4 py-6 text-sm text-black/50">
      No patterns saved yet. Go to the editor, set a path (e.g. <code>practice/my-groove</code>), and it will auto-save here.
    </div>

    <div v-else class="border border-black/10 bg-white shadow-panel divide-y divide-black/5">
      <TreeNode
        :node="tree"
        :collapsed="collapsed"
        node-key=""
        :depth="0"
        @toggle="toggleCollapse"
        @open="openPattern"
        @delete="deletePattern"
      />
    </div>

    <div v-if="statusMessage" class="mt-3 text-sm text-black/60">{{ statusMessage }}</div>
  </div>
</template>
