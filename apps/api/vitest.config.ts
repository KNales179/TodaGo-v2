import { defineConfig } from 'vitest/config'

// The first in-memory MongoDB start downloads a binary, so hooks get a long timeout.
export default defineConfig({ test: { include: ['test/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 180_000 } })
