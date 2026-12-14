// Email out (spec §8): Brevo's transactional API when a key is set, otherwise the console.
import type { Config } from '../config.ts'

export interface Mailer {
  send(to: string, subject: string, text: string): Promise<void>
}

export function brevoMailer(config: Config, fetchImpl: typeof fetch = fetch): Mailer {
  return {
    async send(to, subject, text) {
      const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': config.brevoKey ?? '', 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { email: config.mailFromEmail, name: config.mailFromName }, to: [{ email: to }], subject, textContent: text }),
      })
      if (!res.ok) throw new Error(`brevo: HTTP ${res.status}`)
    },
  }
}

export function consoleMailer(): Mailer {
  return {
    async send(to, subject, text) {
      console.log(`[mail] to=${to} subject=${subject}\n${text}`)
    },
  }
}

export function memoryMailer(): Mailer & { sent: { to: string; subject: string; text: string }[] } {
  const sent: { to: string; subject: string; text: string }[] = []
  return {
    sent,
    async send(to, subject, text) {
      sent.push({ to, subject, text })
    },
  }
}

export const mailerFor = (config: Config): Mailer => (config.brevoKey ? brevoMailer(config) : consoleMailer())
