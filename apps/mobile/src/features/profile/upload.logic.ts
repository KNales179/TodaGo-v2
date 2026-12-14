// A signed upload straight to Cloudinary (spec §13/§14): the form carries exactly the fields the server signed.
import type { SignOut } from '@todago/contracts'

export function cloudinaryForm(sign: SignOut): { url: string; fields: Record<string, string>; documentId: string } {
  return {
    url: `https://api.cloudinary.com/v1_1/${sign.cloudName}/image/upload`,
    fields: {
      api_key: sign.apiKey,
      timestamp: String(sign.timestamp),
      signature: sign.signature,
      folder: sign.folder,
      public_id: sign.publicId,
      type: sign.type,
    },
    documentId: `${sign.folder}/${sign.publicId}`,
  }
}
