<script setup lang="ts">
import { reactive, ref } from 'vue'
import type { MonitorInput } from '../../shared/types'

const props = defineProps<{ initial?: MonitorInput | null; busy?: boolean; title: string }>()
const emit = defineEmits<{ submit: [value: MonitorInput]; cancel: [] }>()

const defaults: MonitorInput = {
  name: '',
  url: 'https://',
  method: 'GET',
  intervalMinutes: 5,
  timeoutMs: 15000,
  slowMs: 3000,
  expectedStatus: null,
  keyword: null,
  followRedirects: true,
  paused: false,
  sortOrder: 100,
}

const form = reactive<MonitorInput>({ ...defaults, ...(props.initial ?? {}) })
const expected = ref(form.expectedStatus == null ? '' : String(form.expectedStatus))
const keyword = ref(form.keyword ?? '')

function submit() {
  emit('submit', {
    ...form,
    name: form.name.trim(),
    url: form.url.trim(),
    expectedStatus: expected.value.trim() ? Number(expected.value) : null,
    keyword: keyword.value.trim() || null,
  })
}
</script>

<template>
  <form class="space-y-5" @submit.prevent="submit">
    <h2 class="font-display text-2xl font-semibold tracking-tight">{{ title }}</h2>

    <div class="grid gap-4 sm:grid-cols-2">
      <label class="block sm:col-span-1">
        <span class="eyebrow">Name</span>
        <input v-model="form.name" class="field mt-2" required maxlength="80" placeholder="Portfolio" />
      </label>
      <label class="block sm:col-span-1">
        <span class="eyebrow">URL</span>
        <input v-model="form.url" class="field mt-2 font-mono text-sm" required type="url" placeholder="https://example.com/" />
      </label>
      <label class="block">
        <span class="eyebrow">Check every (min)</span>
        <input v-model.number="form.intervalMinutes" class="field mt-2" type="number" min="1" max="60" required />
      </label>
      <label class="block">
        <span class="eyebrow">Slow above (ms)</span>
        <input v-model.number="form.slowMs" class="field mt-2" type="number" min="50" max="60000" step="50" required />
      </label>
      <label class="block">
        <span class="eyebrow">Timeout (ms)</span>
        <input v-model.number="form.timeoutMs" class="field mt-2" type="number" min="1000" max="30000" step="500" required />
      </label>
      <label class="block">
        <span class="eyebrow">Method</span>
        <select v-model="form.method" class="field mt-2">
          <option value="GET">GET</option>
          <option value="HEAD">HEAD</option>
        </select>
      </label>
      <label class="block">
        <span class="eyebrow">Expected status</span>
        <input v-model="expected" class="field mt-2" inputmode="numeric" pattern="[1-5][0-9][0-9]" placeholder="Any 2xx / 3xx" />
      </label>
      <label class="block">
        <span class="eyebrow">Keyword in body</span>
        <input v-model="keyword" class="field mt-2" maxlength="200" placeholder="Optional" :disabled="form.method === 'HEAD'" />
      </label>
      <label class="block">
        <span class="eyebrow">Sort order</span>
        <input v-model.number="form.sortOrder" class="field mt-2" type="number" step="1" />
      </label>
    </div>

    <div class="flex flex-wrap gap-x-6 gap-y-3 text-sm">
      <label class="flex cursor-pointer items-center gap-2">
        <input v-model="form.followRedirects" type="checkbox" class="size-4 accent-[#5b8cff]" />
        Follow redirects
      </label>
      <label class="flex cursor-pointer items-center gap-2">
        <input v-model="form.paused" type="checkbox" class="size-4 accent-[#5b8cff]" />
        Paused
      </label>
    </div>

    <div class="flex flex-wrap justify-end gap-2 pt-2">
      <button type="button" class="btn btn-ghost" @click="emit('cancel')">Cancel</button>
      <button type="submit" class="btn btn-primary" :disabled="busy">{{ busy ? 'Saving…' : 'Save monitor' }}</button>
    </div>
  </form>
</template>
