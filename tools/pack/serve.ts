// A static server for the town packs, so the phone can download Lucena in development without the API
// (stage 7 puts the same folder on static hosting). `pnpm packs:serve` → http://<this computer>:4100/lucena/…
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

const TYPES: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
}

/** The file a request path names, or null when it is outside `root`. */
function fileFor(root: string, urlPath: string): string | null {
  let path: string
  try {
    path = decodeURIComponent(urlPath.split('?')[0] ?? '')
  } catch {
    return null
  }
  const file = resolve(root, `.${path}`)
  return file.startsWith(root + sep) ? file : null
}

export function startPackServer(root: string, port: number): Promise<{ port: number; close(): Promise<void> }> {
  const base = resolve(root)
  const server = createServer(async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    const file = fileFor(base, req.url ?? '/')
    try {
      if (!file || !(await stat(file)).isFile()) throw new Error('not a file')
      const body = await readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Content-Length': body.length })
      res.end(req.method === 'HEAD' ? undefined : body)
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' })
      res.end('Not found')
    }
  })
  return new Promise((ok) => {
    server.listen(port, () =>
      ok({
        port: (server.address() as AddressInfo).port,
        close: () => new Promise<void>((done) => server.close(() => done())),
      }),
    )
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const root = resolve(import.meta.dirname, '..', '..', 'packs')
  const { port } = await startPackServer(root, Number(process.env.PORT ?? 4100))
  console.log(`Serving ${root} at http://localhost:${port}/ (phones on this Wi-Fi: http://<this computer's IP>:${port}/)`)
}
