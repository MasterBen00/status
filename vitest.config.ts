import { defineConfig } from 'vitest/config'

// Unit tests cover the pure logic in worker/lib (no Workers runtime needed).
export default defineConfig({
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
})
