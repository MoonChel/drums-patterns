<script setup>
defineProps({
  items: {
    type: Array,
    required: true,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  presets: {
    type: Array,
    required: true,
  },
  selectedId: {
    type: Number,
    default: null,
  },
})

const emit = defineEmits(['load', 'delete', 'load-preset'])
</script>

<template>
  <aside class="space-y-4 border border-black/10 bg-white p-4 shadow-panel">
    <section>
      <div class="mb-2 flex items-end justify-between gap-3 border-b border-black/10 pb-2">
        <h2 class="font-display text-lg">Library</h2>
        <p class="text-xs uppercase tracking-[0.18em] text-black/50">{{ loading ? 'Refreshing' : `${items.length} saved` }}</p>
      </div>

      <div v-if="items.length" class="space-y-2">
        <div
          v-for="item in items"
          :key="item.id"
          class="border px-3 py-2"
          :class="item.id === selectedId ? 'border-rust bg-orange-50' : 'border-black/10 bg-canvas/60'"
        >
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold">{{ item.name }}</p>
              <p class="text-xs text-black/60">{{ item.steps }} · {{ item.bpm }} BPM</p>
            </div>
            <div class="flex items-center gap-1">
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
                title="Load pattern"
                aria-label="Load pattern"
                @click="emit('load', item.id)"
              >
                ↺
              </button>
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-rust hover:text-white"
                title="Delete pattern"
                aria-label="Delete pattern"
                @click="emit('delete', item.id)"
              >
                ×
              </button>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="border border-black/10 bg-canvas px-3 py-3 text-sm text-black/60">
        No saved patterns yet.
      </div>
    </section>

    <section>
      <div class="mb-2 border-b border-black/10 pb-2">
        <h2 class="font-display text-lg">Presets</h2>
      </div>

      <div class="space-y-2">
        <div
          v-for="preset in presets"
          :key="preset.id"
          class="border border-black/10 bg-canvas/60 px-3 py-2"
        >
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold">{{ preset.name }}</p>
              <p class="text-xs text-black/60">{{ preset.steps }} · {{ preset.bpm }} BPM</p>
            </div>
            <button
              type="button"
              class="flex h-7 w-7 items-center justify-center border border-black/15 bg-white text-sm hover:bg-black hover:text-white"
              title="Load preset"
              aria-label="Load preset"
              @click="emit('load-preset', preset.id)"
            >
              ↺
            </button>
          </div>
        </div>
      </div>
    </section>
  </aside>
</template>
