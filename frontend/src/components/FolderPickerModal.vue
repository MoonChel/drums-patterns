<script setup>
import { computed, ref } from 'vue'
import { ChevronRight } from 'lucide-vue-next'

const props = defineProps({
  folders: { type: Array, required: true },
})

const emit = defineEmits(['select', 'cancel'])

const currentPath = ref('')

const breadcrumbs = computed(() => {
  if (!currentPath.value) return []
  return currentPath.value.split('/')
})

const childFolders = computed(() => {
  const prefix = currentPath.value ? currentPath.value + '/' : ''
  const seen = new Set()
  for (const f of props.folders) {
    if (currentPath.value && !f.startsWith(prefix)) continue
    if (!currentPath.value && f.includes('/')) continue
    const rest = currentPath.value ? f.slice(prefix.length) : f
    const name = rest.split('/')[0]
    if (name) seen.add(name)
  }
  return Array.from(seen).sort()
})

function navigateTo(index) {
  // index -1 = root
  if (index < 0) {
    currentPath.value = ''
  } else {
    currentPath.value = breadcrumbs.value.slice(0, index + 1).join('/')
  }
}

function enterFolder(name) {
  currentPath.value = currentPath.value ? `${currentPath.value}/${name}` : name
}
</script>

<template>
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/40" @click.self="emit('cancel')">
    <div class="w-full max-w-sm bg-white shadow-lg">
      <!-- Header -->
      <div class="border-b border-black/10 px-4 py-3">
        <p class="text-sm font-semibold">Move to folder</p>
      </div>

      <!-- Breadcrumb -->
      <div class="flex items-center gap-1 border-b border-black/10 px-4 py-2 text-sm">
        <button
          class="hover:text-black"
          :class="!currentPath ? 'font-semibold text-black' : 'text-black/50'"
          @click="navigateTo(-1)"
        >Library</button>
        <template v-for="(seg, i) in breadcrumbs" :key="i">
          <ChevronRight class="w-3 h-3 text-black/30 shrink-0" />
          <button
            class="hover:text-black"
            :class="i === breadcrumbs.length - 1 ? 'font-semibold text-black' : 'text-black/50'"
            @click="navigateTo(i)"
          >{{ seg }}</button>
        </template>
      </div>

      <!-- Folder list -->
      <div class="max-h-60 overflow-y-auto">
        <div v-if="childFolders.length === 0" class="px-4 py-6 text-center text-sm text-black/40">
          No subfolders
        </div>
        <button
          v-for="name in childFolders"
          :key="name"
          type="button"
          class="flex w-full items-center gap-3 border-b border-black/5 px-4 py-3 text-left text-sm hover:bg-canvas"
          @click="enterFolder(name)"
        >
          <span class="flex-1 font-medium">{{ name }}</span>
          <ChevronRight class="w-4 h-4 text-black/30 shrink-0" />
        </button>
      </div>

      <!-- Actions -->
      <div class="flex items-center justify-between border-t border-black/10 px-4 py-3">
        <button
          type="button"
          class="border border-black/15 bg-white px-3 py-1.5 text-sm font-semibold hover:bg-black/5"
          @click="emit('cancel')"
        >Cancel</button>
        <button
          type="button"
          class="border border-black/15 bg-black px-3 py-1.5 text-sm font-semibold text-white hover:bg-black/80"
          @click="emit('select', currentPath)"
        >Move here</button>
      </div>
    </div>
  </div>
</template>
