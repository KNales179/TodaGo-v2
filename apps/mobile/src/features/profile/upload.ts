// Pick a photo and upload it straight to Cloudinary with the server's signature, then tell the server.
import * as ImagePicker from 'expo-image-picker'
import { ApiFailure } from '../../lib/api/http.ts'
import type { UploadPurpose } from '../../lib/api/client.ts'
import { api } from '../../lib/app.ts'
import { cloudinaryForm } from './upload.logic.ts'

/** False when the person closed the picker; throws ApiFailure when the upload fails. */
export async function uploadDocument(purpose: UploadPurpose): Promise<boolean> {
  const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 })
  if (picked.canceled || !picked.assets[0]) return false
  const asset = picked.assets[0]
  const form = cloudinaryForm(await api.signUpload(purpose))
  const body = new FormData()
  for (const [k, v] of Object.entries(form.fields)) body.append(k, v)
  // React Native's FormData takes a { uri, name, type } file part.
  body.append('file', { uri: asset.uri, name: asset.fileName ?? 'photo.jpg', type: asset.mimeType ?? 'image/jpeg' } as unknown as Blob)
  let res: Response
  try {
    res = await fetch(form.url, { method: 'POST', body })
  } catch {
    throw new ApiFailure(0, 'network')
  }
  if (!res.ok) throw new ApiFailure(res.status, 'bad_upload')
  await api.saveDocument(purpose, form.documentId)
  return true
}
