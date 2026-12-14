// Downloads the go-pmtiles command-line tool into tools/ (once). It cuts our town's map out of the world map.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const TOOLS = resolve('tools/pack/bin')
const EXE = process.platform === 'win32' ? 'pmtiles.exe' : 'pmtiles'

export async function getPmtiles(): Promise<string> {
  const bin = join(TOOLS, EXE)
  if (existsSync(bin)) return bin
  mkdirSync(TOOLS, { recursive: true })

  const res = await fetch('https://api.github.com/repos/protomaps/go-pmtiles/releases/latest', {
    headers: { 'User-Agent': 'sakto-pack-build/0.1', Accept: 'application/vnd.github+json' },
  })
  if (!res.ok) throw new Error(`GitHub releases: HTTP ${res.status}`)
  const release = (await res.json()) as { tag_name: string; assets: { name: string; browser_download_url: string }[] }

  const os = { win32: 'Windows', darwin: 'Darwin', linux: 'Linux' }[process.platform as string]
  const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64'
  const asset = release.assets.find((a) => a.name.includes(`_${os}_${arch}`) || a.name.includes(`${os}_${arch}`))
  if (!os || !asset) throw new Error(`No go-pmtiles build for ${process.platform}/${process.arch} in ${release.tag_name}`)

  console.log(`Downloading ${asset.name} …`)
  const file = join(TOOLS, asset.name)
  const dl = await fetch(asset.browser_download_url)
  if (!dl.ok) throw new Error(`Download ${asset.name}: HTTP ${dl.status}`)
  writeFileSync(file, Buffer.from(await dl.arrayBuffer()))

  if (file.endsWith('.zip') && process.platform === 'win32') {
    execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -Force -LiteralPath '${file}' -DestinationPath '${TOOLS}'`])
  } else if (file.endsWith('.zip')) {
    execFileSync('unzip', ['-o', file, '-d', TOOLS])
  } else {
    execFileSync('tar', ['-xzf', file, '-C', TOOLS])
  }
  if (!existsSync(bin)) throw new Error(`Unpacked ${asset.name} but found no ${EXE} (got: ${readdirSync(TOOLS).join(', ')})`)
  return bin
}

