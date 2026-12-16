// PackStorage in the browser (spec: real map design): IndexedDB database `todago-pack`, store `files`, keys
// `<area>/<name>`. Same contract as fs-storage.ts on phones.
import type { PackArea, PackStorage } from '@todago/core'

const DB = 'todago-pack'
const STORE = 'files'
let opening: Promise<IDBDatabase> | null = null

function db(): Promise<IDBDatabase> {
  opening ??= new Promise((ok, fail) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => ok(req.result)
    req.onerror = () => fail(req.error)
  })
  return opening
}

function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then(
    (d) =>
      new Promise<T | undefined>((ok, fail) => {
        const tx = d.transaction(STORE, mode)
        const req = work(tx.objectStore(STORE))
        tx.oncomplete = () => ok(req ? req.result : undefined)
        tx.onerror = () => fail(tx.error)
        tx.onabort = () => fail(tx.error)
      }),
  )
}

export const fsPackStorage: PackStorage = {
  async read(area: PackArea, name: string) {
    const v = await run<ArrayBuffer>('readonly', (s) => s.get(`${area}/${name}`) as IDBRequest<ArrayBuffer>)
    return v ? new Uint8Array(v) : null
  },
  async write(area: PackArea, name: string, bytes: Uint8Array) {
    await run('readwrite', (s) => void s.put(bytes.slice().buffer, `${area}/${name}`))
  },
  async clear(area: PackArea) {
    await run('readwrite', (s) => void s.delete(IDBKeyRange.bound(`${area}/`, `${area}/￿`)))
  },
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error("This browser can't check downloads here. Open it from localhost or https.")
  const digest = await subtle.digest('SHA-256', bytes.slice().buffer)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** The web map host reads bytes directly; base64 is only for the native WebView bridge. */
export async function packFileBase64(_name: string): Promise<string | null> {
  return null
}
