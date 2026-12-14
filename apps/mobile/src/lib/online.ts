// Whether the API answered lately (spec §14's offline banner). Set by the wake-up and by failed calls.
import { useSyncExternalStore } from 'react'

let online = true
const listeners = new Set<() => void>()
export const getOnline = () => online
export function setOnline(v: boolean) {
  if (v === online) return
  online = v
  listeners.forEach((fn) => fn())
}
export const useOnline = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
    () => online,
  )
