// Cloudinary signing (spec §13) with node:crypto: signed uploads go straight from the phone to Cloudinary, and
// private documents are shown to admins through signed links.
import { createHash } from 'node:crypto'
import type { Config } from '../../config.ts'

type Cloud = NonNullable<Config['cloudinary']>

/** Cloudinary's API signature: SHA-1 of the sorted key=value pairs joined with &, then the secret. */
export function signParams(params: Record<string, string | number>, apiSecret: string): string {
  const joined = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&')
  return createHash('sha1').update(joined + apiSecret).digest('hex')
}

export const DOC_LINK_LIFE_S = 600

/** A private download link for an `authenticated` image that Cloudinary refuses after `expires_at` (10 minutes). */
export function signedDeliveryUrl(cloud: Cloud, publicId: string, now: Date): { url: string; expiresAt: string } {
  const timestamp = Math.floor(now.getTime() / 1000)
  const expires_at = timestamp + DOC_LINK_LIFE_S
  const params = { public_id: publicId, type: 'authenticated', timestamp, expires_at }
  const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: cloud.apiKey, signature: signParams(params, cloud.apiSecret) })
  return { url: `https://api.cloudinary.com/v1_1/${cloud.cloudName}/image/download?${q}`, expiresAt: new Date(expires_at * 1000).toISOString() }
}

export const publicUrl = (cloud: Cloud, publicId: string) => `https://res.cloudinary.com/${cloud.cloudName}/image/upload/${publicId}`
