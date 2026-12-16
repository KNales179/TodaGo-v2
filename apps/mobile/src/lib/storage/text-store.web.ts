// Small text files in the browser: localStorage, one key per file.
const key = (name: string) => `todago.${name}`

export async function readText(name: string): Promise<string | null> {
  return globalThis.localStorage?.getItem(key(name)) ?? null
}

export async function writeText(name: string, text: string): Promise<void> {
  globalThis.localStorage?.setItem(key(name), text)
}
