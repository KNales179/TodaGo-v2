// Small text files kept on the phone (settings, saved admin data), in the app's document folder.
// The browser build uses text-store.web.ts (localStorage) instead.
import { File, Paths } from 'expo-file-system'

export async function readText(name: string): Promise<string | null> {
  const f = new File(Paths.document, name)
  return f.exists ? await f.text() : null
}

export async function writeText(name: string, text: string): Promise<void> {
  const f = new File(Paths.document, name)
  if (!f.exists) f.create({ overwrite: true })
  await f.write(text)
}
