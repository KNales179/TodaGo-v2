// RFC 6238 TOTP (SHA-1, 6 digits, 30 s steps, ±1 step) for the admin two-step login. Our own, no library.
import { createHmac, randomBytes } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const STEP_S = 30

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const b of bytes) {
    value = ((value << 8) | b) & 0xffff
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/=+$/, '')
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch)
    if (i < 0) throw new Error('bad base32')
    value = ((value << 5) | i) & 0xffff
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

function codeAtStep(key: Buffer, step: number): string {
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(step))
  const h = createHmac('sha1', key).update(msg).digest()
  const off = h[h.length - 1] & 0xf
  const bin = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3]
  return String(bin % 1_000_000).padStart(6, '0')
}

const stepOf = (at: Date) => Math.floor(at.getTime() / 1000 / STEP_S)

export const totpCode = (secretBase32: string, at: Date) => codeAtStep(base32Decode(secretBase32), stepOf(at))

export function verifyTotp(secretBase32: string, code: string, at: Date): boolean {
  if (!/^\d{6}$/.test(code)) return false
  const key = base32Decode(secretBase32)
  const step = stepOf(at)
  return [step - 1, step, step + 1].some((s) => codeAtStep(key, s) === code)
}

export const newTotpSecret = () => base32Encode(randomBytes(20))

export const otpauthUrl = (secret: string, email: string) => `otpauth://totp/TODA-GO:${encodeURIComponent(email)}?secret=${secret}&issuer=TODA-GO`
