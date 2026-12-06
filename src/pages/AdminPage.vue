<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { AdminMonitor, CheckSummary, MonitorInput } from '../../shared/types'
import { formatMs } from '../../shared/format'
import MonitorForm from '../components/MonitorForm.vue'
import OperationsPanel from '../components/OperationsPanel.vue'
import { ApiError, api } from '../lib/api'
import { STATE_BG, STATE_LABEL, STATE_TEXT, formatDateTime, timeAgo } from '../lib/ui'

const phase = ref<'loading' | 'login' | 'ready' | 'unconfigured'>('loading')
const password = ref('')
const loginError = ref<string | null>(null)
const busy = ref(false)

const monitors = ref<AdminMonitor[]>([])
const message = ref<{ type: 'ok' | 'error'; text: string } | null>(null)
const checking = ref(new Set<number>())
const editing = ref<AdminMonitor | 'new' | null>(null)
const saving = ref(false)
const history = ref<{ id: number; checks: CheckSummary[] } | null>(null)

function flash(type: 'ok' | 'error', text: string) {
  message.value = { type, text }
  setTimeout(() => {
    if (message.value?.text === text) message.value = null
  }, 5000)
}

async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) phase.value = 'login'
    flash('error', e instanceof Error ? e.message : String(e))
  }
}

async function loadMonitors() {
  const r = await guard(() => api.monitors())
  if (r) monitors.value = r.monitors
}

onMounted(async () => {
  try {
    const s = await api.session()
    if (!s.configured) phase.value = 'unconfigured'
    else if (s.authenticated) {
      phase.value = 'ready'
      await loadMonitors()
    } else phase.value = 'login'
  } catch {
    phase.value = 'login'
  }
})

async function login() {
  busy.value = true
  loginError.value = null
  try {
    await api.login(password.value)
    password.value = ''
    phase.value = 'ready'
    await loadMonitors()
  } catch (e) {
    loginError.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}

async function logout() {
  await api.logout().catch(() => {})
  phase.value = 'login'
  monitors.value = []
}

const toInput = (m: AdminMonitor): MonitorInput => ({
  name: m.name,
  url: m.url,
  method: m.method,
  intervalMinutes: m.intervalMinutes,
  timeoutMs: m.timeoutMs,
  slowMs: m.slowMs,
  expectedStatus: m.expectedStatus,
  keyword: m.keyword,
  followRedirects: m.followRedirects,
  paused: m.paused,
  sortOrder: m.sortOrder,
})

async function save(value: MonitorInput) {
  saving.value = true
  const target = editing.value
  const ok = await guard(async () => {
    if (target === 'new') await api.createMonitor(value)
    else if (target) await api.updateMonitor(target.id, value)
    return true
  })
  saving.value = false
  if (ok) {
    flash('ok', target === 'new' ? `Added ${value.name}` : `Saved ${value.name}`)
    editing.value = null
    await loadMonitors()
  }
}

async function togglePause(m: AdminMonitor) {
  const ok = await guard(() => api.updateMonitor(m.id, { ...toInput(m), paused: !m.paused }))
  if (ok) {
    flash('ok', `${m.paused ? 'Resumed' : 'Paused'} ${m.name}`)
    await loadMonitors()
  }
}

async function remove(m: AdminMonitor) {
  if (!confirm(`Delete "${m.name}" and all of its history? This cannot be undone.`)) return
  const ok = await guard(() => api.deleteMonitor(m.id))
  if (ok) {
    flash('ok', `Deleted ${m.name}`)
    if (editing.value !== 'new' && editing.value?.id === m.id) editing.value = null
    await loadMonitors()
  }
}

async function checkNow(m: AdminMonitor) {
  checking.value.add(m.id)
  const r = await guard(() => api.checkNow(m.id))
  checking.value.delete(m.id)
  if (r) {
    const c = r.check
    flash(c.state === 'up' ? 'ok' : 'error', `${m.name}: ${STATE_LABEL[c.state]}${c.httpStatus ? ` · HTTP ${c.httpStatus}` : ''} · ${formatMs(c.responseMs)}${c.error ? ` — ${c.error}` : ''}`)
    await loadMonitors()
    if (history.value?.id === m.id) await showHistory(m, true)
  }
}

async function checkAll() {
  busy.value = true
  const r = await guard(() => api.checkAll())
  busy.value = false
  if (r) {
    flash('ok', `Checked ${r.checked} monitor(s)`)
    await loadMonitors()
  }
}

async function testAlert() {
  const r = await guard(() => api.testAlert())
  if (r) {
    const failed = r.results.filter((x) => x.error)
    if (failed.length) flash('error', failed.map((f) => `${f.channel}: ${f.error}`).join('; '))
    else flash('ok', `Test alert sent via ${r.results.map((x) => x.channel).join(', ')}`)
  }
}

async function showHistory(m: AdminMonitor, keepOpen = false) {
  if (!keepOpen && history.value?.id === m.id) {
    history.value = null
    return
  }
  const r = await guard(() => api.checks(m.id))
  if (r) history.value = { id: m.id, checks: r.checks }
}
</script>

<template>
  <div class="space-y-6">
    <!-- Login -->
    <section v-if="phase === 'login'" class="card card-glow rise mx-auto max-w-md px-7 py-8">
      <p class="eyebrow">Admin</p>
      <h1 class="mt-2 font-display text-3xl font-semibold tracking-tight">Sign in</h1>
      <form class="mt-6 space-y-4" @submit.prevent="login">
        <label class="block">
          <span class="eyebrow">Password</span>
          <input v-model="password" type="password" class="field mt-2" autocomplete="current-password" required autofocus />
        </label>
        <p v-if="loginError" class="text-sm text-danger" role="alert">{{ loginError }}</p>
        <button class="btn btn-primary w-full" :disabled="busy || !password">{{ busy ? 'Signing in…' : 'Sign in' }}</button>
      </form>
    </section>

    <section v-else-if="phase === 'unconfigured'" class="card mx-auto max-w-lg px-7 py-8">
      <p class="eyebrow">Admin</p>
      <h1 class="mt-2 font-display text-2xl font-semibold">Not configured</h1>
      <p class="mt-3 text-muted">
        Set the <code class="font-mono text-fg">ADMIN_PASSWORD</code> and <code class="font-mono text-fg">SESSION_SECRET</code> Worker secrets to enable the admin page.
      </p>
    </section>

    <template v-else-if="phase === 'ready'">
      <section class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Admin</p>
          <h1 class="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">Monitors</h1>
        </div>
        <div class="flex flex-wrap gap-2">
          <button class="btn btn-ghost btn-sm" @click="testAlert">Test alert</button>
          <button class="btn btn-ghost btn-sm" :disabled="busy" @click="checkAll">{{ busy ? 'Checking…' : 'Check all' }}</button>
          <button class="btn btn-ghost btn-sm" @click="logout">Sign out</button>
          <button class="btn btn-primary btn-sm" @click="editing = 'new'">+ Add monitor</button>
        </div>
      </section>

      <Transition enter-from-class="opacity-0 -translate-y-1" enter-active-class="transition" leave-active-class="transition" leave-to-class="opacity-0">
        <p
          v-if="message"
          class="card px-5 py-3 text-sm break-words"
          :class="message.type === 'ok' ? 'text-ok' : 'text-danger'"
          role="status"
        >{{ message.text }}</p>
      </Transition>

      <section v-if="editing" class="card card-glow px-6 py-6 sm:px-8">
        <MonitorForm
          :key="editing === 'new' ? 'new' : editing.id"
          :title="editing === 'new' ? 'Add monitor' : `Edit ${editing.name}`"
          :initial="editing === 'new' ? null : toInput(editing)"
          :busy="saving"
          @submit="save"
          @cancel="editing = null"
        />
      </section>

      <section class="card overflow-hidden">
        <ul class="divide-y divide-line">
          <li v-for="m in monitors" :key="m.id" class="px-5 py-4 sm:px-7">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex min-w-0 items-center gap-3">
                <span class="size-2.5 shrink-0 rounded-full" :class="STATE_BG[m.paused ? 'unknown' : m.state]" />
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-x-2">
                    <span class="font-medium">{{ m.name }}</span>
                    <span class="font-mono text-[0.6875rem] tracking-[0.1em] uppercase" :class="STATE_TEXT[m.paused ? 'unknown' : m.state]">
                      {{ m.paused ? 'Paused' : STATE_LABEL[m.state] }}
                    </span>
                  </div>
                  <p class="truncate font-mono text-xs text-faint">{{ m.url }}</p>
                </div>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button class="btn btn-ghost btn-sm" :disabled="checking.has(m.id)" @click="checkNow(m)">
                  {{ checking.has(m.id) ? 'Checking…' : 'Check now' }}
                </button>
                <button class="btn btn-ghost btn-sm" @click="showHistory(m)">{{ history?.id === m.id ? 'Hide' : 'History' }}</button>
                <button class="btn btn-ghost btn-sm" @click="editing = m">Edit</button>
                <button class="btn btn-ghost btn-sm" @click="togglePause(m)">{{ m.paused ? 'Resume' : 'Pause' }}</button>
                <button class="btn btn-danger btn-sm" @click="remove(m)">Delete</button>
              </div>
            </div>
            <p class="mt-2 font-mono text-[0.6875rem] text-faint">
              every {{ m.intervalMinutes }} min · slow &gt; {{ m.slowMs }} ms · timeout {{ m.timeoutMs }} ms
              <template v-if="m.expectedStatus"> · expect {{ m.expectedStatus }}</template>
              <template v-if="m.keyword"> · keyword “{{ m.keyword }}”</template>
              <template v-if="!m.followRedirects"> · no redirects</template>
              · checked {{ timeAgo(m.lastCheckedAt) }}
              <template v-if="m.lastCheck"> · {{ formatMs(m.lastCheck.responseMs) }}</template>
            </p>
            <p v-if="m.lastCheck?.error && !m.paused" class="mt-1 text-xs break-words" :class="STATE_TEXT[m.lastCheck.state]">
              {{ m.lastCheck.error }}
            </p>

            <div v-if="history?.id === m.id" class="mt-4 overflow-x-auto rounded-2xl border border-line">
              <table class="w-full text-left font-mono text-xs">
                <thead class="text-faint uppercase">
                  <tr>
                    <th class="px-3 py-2 font-medium">Time</th>
                    <th class="px-3 py-2 font-medium">State</th>
                    <th class="px-3 py-2 font-medium">HTTP</th>
                    <th class="px-3 py-2 text-right font-medium">TTFB</th>
                    <th class="px-3 py-2 text-right font-medium">Total</th>
                    <th class="px-3 py-2 font-medium">Error</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-line border-t border-line">
                  <tr v-for="c in history.checks" :key="c.ts">
                    <td class="px-3 py-2 whitespace-nowrap">{{ formatDateTime(c.ts) }}</td>
                    <td class="px-3 py-2" :class="STATE_TEXT[c.state]">{{ c.state }}<span v-if="c.planned" class="ml-1 text-faint">· planned</span></td>
                    <td class="px-3 py-2">{{ c.httpStatus ?? '—' }}</td>
                    <td class="px-3 py-2 text-right whitespace-nowrap">{{ formatMs(c.ttfbMs) }}</td>
                    <td class="px-3 py-2 text-right whitespace-nowrap">{{ formatMs(c.responseMs) }}</td>
                    <td class="max-w-xs truncate px-3 py-2 text-muted" :title="c.error ?? ''">{{ c.error ?? '' }}</td>
                  </tr>
                  <tr v-if="!history.checks.length">
                    <td colspan="6" class="px-3 py-4 text-center text-faint">No checks yet</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </li>
          <li v-if="!monitors.length" class="px-7 py-10 text-center text-muted">No monitors yet. Add one above.</li>
        </ul>
      </section>
      <OperationsPanel :monitors="monitors" @unauthorized="phase = 'login'" />
    </template>

    <div v-else class="h-40 animate-pulse rounded-[28px] bg-surface/60" />
  </div>
</template>
