// The app's saved admin data: the TODA list (with lines) and the current fares, refreshed whenever the server answers.
import { api } from './app.ts'
import { isDemo } from './demo/mode.ts'
import { createSavedData } from './saved-data.logic.ts'
import { readText, writeText } from './storage/text-store.ts'

export const savedData = createSavedData({ read: readText, write: writeText }, isDemo)

export const todasQuery = () => savedData.cached('todas.json', api.todas)
export const faresQuery = () => savedData.cached('fares.json', api.fares)

/** Fetches and saves both; called when the server answers at start-up. Errors are left for the screens to show. */
export async function refreshSavedData(): Promise<void> {
  await Promise.all([todasQuery(), faresQuery()].map((p) => p.catch(() => undefined)))
}
