<script setup>
import { RouterView } from 'vue-router'
import { volume } from './lib/volume'
</script>

<template>
  <div class="mx-auto flex min-h-screen max-w-6xl flex-col px-4 sm:px-6 lg:px-8">
    <header class="flex items-center justify-between border-b border-black/10 py-4">
      <h1 class="font-display text-2xl leading-tight">Drum Practice</h1>
      <div class="flex items-center gap-2">
        <span class="text-xs uppercase tracking-[0.18em] text-black/40">Vol</span>
        <input
          v-model.number="volume"
          type="range"
          min="0"
          max="100"
          class="w-36 accent-black h-2"
        />
        <span class="w-7 text-right text-sm tabular-nums text-black/50">{{ volume }}</span>
      </div>
    </header>
    <main class="flex-1">
      <RouterView />
    </main>
  </div>
</template>
