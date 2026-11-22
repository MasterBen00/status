<script setup lang="ts">
import LogoMark from './components/LogoMark.vue'
import ThemeToggle from './components/ThemeToggle.vue'
</script>

<template>
  <div class="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-4 sm:px-6">
    <header class="flex items-center justify-between gap-3 py-5 sm:py-7">
      <RouterLink to="/" class="group flex items-center gap-3">
        <LogoMark class="size-9 shrink-0 transition-transform group-hover:-rotate-6" />
        <span class="leading-tight">
          <span class="block font-display text-lg font-semibold tracking-tight">Status</span>
          <span class="block font-mono text-[0.6875rem] tracking-[0.14em] text-faint uppercase">baniamin.com</span>
        </span>
      </RouterLink>
      <div class="flex items-center gap-2">
        <a href="https://baniamin.com" class="btn btn-ghost btn-sm hidden sm:inline-flex">baniamin.com ↗</a>
        <ThemeToggle />
      </div>
    </header>

    <main class="flex-1 pb-16">
      <RouterView />
    </main>

    <footer class="flex flex-col items-center justify-between gap-2 border-t border-line py-6 text-sm text-muted sm:flex-row">
      <span>
        Made by
        <a href="https://baniamin.com" class="font-medium text-fg underline-offset-4 hover:underline">Baniamin Shams</a>
      </span>
      <RouterLink to="/admin" class="font-mono text-[0.6875rem] tracking-[0.14em] text-faint uppercase hover:text-muted">
        Admin
      </RouterLink>
    </footer>
  </div>
</template>
