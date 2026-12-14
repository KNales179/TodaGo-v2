// Settings from the environment (spec §12). A missing required setting stops startup with its name.
export interface Config {
  port: number
  mongoUri: string
  jwtSecret: string
  codeSecret: string
  brevoKey: string | null
  mailFromEmail: string | null
  mailFromName: string
  demoMode: boolean
  packsDir: string
  corsOrigins: string[]
  /** Off only in tests, so many logins in a row don't trip the limiter. */
  rateLimit: boolean
  /** From CLOUDINARY_URL (cloudinary://key:secret@cloud); null turns uploads off. */
  cloudinary: { cloudName: string; apiKey: string; apiSecret: string } | null
}

type Env = Record<string, string | undefined>

const MIN_SECRET = 32

function required(env: Env, name: string): string {
  const v = env[name]?.trim()
  if (!v) throw new Error(`missing_setting: ${name}`)
  return v
}

function secret(env: Env, name: string): string {
  const v = required(env, name)
  if (v.length < MIN_SECRET) throw new Error(`weak_setting: ${name}`)
  return v
}

const optional = (env: Env, name: string) => env[name]?.trim() || null

function cloudinary(env: Env): Config['cloudinary'] {
  const url = optional(env, 'CLOUDINARY_URL')
  if (!url) return null
  const m = /^cloudinary:\/\/([^:@/]+):([^@/]+)@([^/?#]+)$/.exec(url)
  if (!m) throw new Error('bad_setting: CLOUDINARY_URL')
  return { apiKey: decodeURIComponent(m[1]!), apiSecret: decodeURIComponent(m[2]!), cloudName: m[3]! }
}

export function loadConfig(env: Env): Config {
  const port = Number(optional(env, 'PORT') ?? 4000)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('bad_setting: PORT')
  return {
    port,
    mongoUri: required(env, 'MONGODB_URI'),
    jwtSecret: secret(env, 'JWT_SECRET'),
    codeSecret: secret(env, 'CODE_SECRET'),
    brevoKey: optional(env, 'BREVO_API_KEY'),
    mailFromEmail: optional(env, 'MAIL_FROM_EMAIL'),
    mailFromName: optional(env, 'MAIL_FROM_NAME') ?? 'TODA-GO',
    demoMode: optional(env, 'DEMO_MODE') === 'true',
    packsDir: optional(env, 'PACKS_DIR') ?? '../../packs',
    corsOrigins: (optional(env, 'CORS_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    rateLimit: true,
    cloudinary: cloudinary(env),
  }
}
