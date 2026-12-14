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

/** A signed delivery link for an `authenticated` image: s--<first 8 chars of url-safe base64 SHA-1(publicId + secret)>--. */
export function signedDeliveryUrl(cloud: Cloud, publicId: string): string {
  const sig = createHash('sha1').update(publicId + cloud.apiSecret).digest('base64url').slice(0, 8)
  return `https://res.cloudinary.com/${cloud.cloudName}/image/authenticated/s--${sig}--/${publicId}`
}

export const publicUrl = (cloud: Cloud, publicId: string) => `https://res.cloudinary.com/${cloud.cloudName}/image/upload/${publicId}`
