// The admin data kept on the phone (spec: real map design): whatever the server last said about TODAs and fares,
// answered from the saved copy when there is no connection. The demo's data is never saved over the real copy.
import { ApiFailure } from './api/http.ts'

export interface TextIO {
  read(name: string): Promise<string | null>
  write(name: string, text: string): Promise<void>
}

export function createSavedData(io: TextIO, isDemo: () => boolean) {
  return {
    async cached<T>(name: string, fetch: () => Promise<T>): Promise<T> {
      try {
        const fresh = await fetch()
        if (!isDemo()) await io.write(name, JSON.stringify(fresh)).catch(() => undefined)
        return fresh
      } catch (err) {
        if (!(err instanceof ApiFailure && err.code === 'network') || isDemo()) throw err
        const text = await io.read(name).catch(() => null)
        if (text === null) throw err
        try {
          return JSON.parse(text) as T
        } catch {
          throw err
        }
      }
    },
  }
}
