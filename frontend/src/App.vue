<script setup>
import { RouterLink, RouterView } from 'vue-router'
</script>

<template>
  <div class="mx-auto flex min-h-screen max-w-screen-2xl flex-col px-4 py-4 sm:px-6 lg:px-8">
    <header class="mb-4 border border-black/10 bg-white px-4 py-3 shadow-panel">
      <div class="flex items-center justify-between gap-4">
        <h1 class="font-display text-2xl leading-tight">Drum Practice Sequencer</h1>
        <nav class="flex gap-2">
          <RouterLink
            to="/"
            class="border border-black/15 px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
            :class="$route.path === '/' ? 'bg-ink text-white' : 'bg-white'"
          >Editor</RouterLink>
          <RouterLink
            to="/library"
            class="border border-black/15 px-3 py-2 text-sm font-semibold hover:bg-black hover:text-white"
            :class="$route.path.startsWith('/library') ? 'bg-ink text-white' : 'bg-white'"
          >Library</RouterLink>
        </nav>
      </div>
    </header>

    <main>
      <RouterView />
    </main>
  </div>
</template>
