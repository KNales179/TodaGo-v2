import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Only plain-TypeScript logic is tested here (src/lib, *.logic.ts); screens are checked by typecheck and the bundle.
export default defineConfig({
  resolve: { alias: { 'expo-constants': fileURLToPath(new URL('./test/stubs/expo-constants.ts', import.meta.url)) } },
  test: { include: ['test/**/*.test.ts'] },
})
