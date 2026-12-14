// Phone push through Expo's push API (spec §13), called with plain fetch. Tests use the memory sender.
import type { PushMessage, PushSender } from '../../deps.ts'

const EXPO_URL = 'https://exp.host/--/api/v2/push/send'

export function expoPush(fetchImpl: typeof fetch = fetch): PushSender {
  return {
    async send(tokens, msg) {
      if (!tokens.length) return
      const res = await fetchImpl(EXPO_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(tokens.map((to) => ({ to, title: msg.title, body: msg.body, data: msg.data ?? {}, sound: 'default' }))),
      })
      if (!res.ok) throw new Error(`expo push failed: ${res.status}`)
    },
  }
}

export function memoryPush() {
  const sent: { tokens: string[]; msg: PushMessage }[] = []
  return {
    sent,
    async send(tokens: string[], msg: PushMessage) {
      sent.push({ tokens, msg })
    },
  } satisfies PushSender & { sent: unknown[] }
}
