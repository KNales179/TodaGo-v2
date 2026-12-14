import { defineConfig } from 'vitest/config'

// Only plain-TypeScript logic is tested here (src/lib, *.logic.ts); screens are checked by typecheck and the bundle.
export default defineConfig({ test: { include: ['test/**/*.test.ts'] } })
