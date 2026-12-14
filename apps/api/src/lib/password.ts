// Passwords: Node's scrypt (spec §12), no native binaries. Stored as scrypt$<salt b64>$<hash b64>.
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

const PARAMS: ScryptOptions = { N: 16384, r: 8, p: 1 }
const KEY_LEN = 64

const derive = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scrypt(pw, salt, KEY_LEN, PARAMS, (err, key) => (err ? reject(err) : resolve(key))))

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('base64')}$${(await derive(pw, salt)).toString('base64')}`
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [kind, saltB64, hashB64] = stored.split('$')
  if (kind !== 'scrypt' || !saltB64 || !hashB64) return false
  const expected = Buffer.from(hashB64, 'base64')
  if (expected.length !== KEY_LEN) return false
  return timingSafeEqual(await derive(pw, Buffer.from(saltB64, 'base64')), expected)
}
