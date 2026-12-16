import { describe, expect, it } from 'vitest'
import { chunkMessages, createAssembler, fitKey, glyphFile, MAP_FILES, MAP_TILT, type MapViewState } from '../src/protocol.ts'

const toB64 = (b: Uint8Array) => Buffer.from(b).toString('base64')

describe('file chunks', () => {
  it('reassemble in any order, and only when the last part arrives', () => {
    const bytes = new Uint8Array(1_300_000).map((_, i) => (i * 7919) % 256)
    const msgs = chunkMessages('map.pmtiles', toB64(bytes))
    expect(msgs).toHaveLength(4) // 1.3 MB → 1.73 M base64 chars → 4 parts of 512 Ki
    const asm = createAssembler()
    const reversed = [...msgs].reverse()
    for (const m of reversed.slice(0, -1)) expect(asm.add(m)).toBeNull()
    const done = asm.add(reversed.at(-1)!)
    expect(done?.name).toBe('map.pmtiles')
    expect(Buffer.from(done!.bytes).equals(Buffer.from(bytes))).toBe(true)
  })

  it('passes whole files through on the web', () => {
    const asm = createAssembler()
    const bytes = new Uint8Array([1, 2, 3])
    expect(asm.add({ t: 'bytes', name: 'x.pbf', bytes: bytes.buffer })).toEqual({ name: 'x.pbf', bytes })
  })
})

describe('pack file names', () => {
  it('flattens font stacks', () => {
    expect(glyphFile('Noto Sans Medium', '0-255')).toBe('glyph-noto-sans-medium-0-255.pbf')
    expect(MAP_FILES).toHaveLength(9)
    expect(MAP_FILES[0]).toBe('map.pmtiles')
  })
})

describe('fitKey', () => {
  const base: MapViewState = {
    mode: 'light',
    tilt: false,
    centre: [121.6, 13.9],
    lines: [{ role: 'route', coords: [[121.6, 13.9], [121.61, 13.91]] }],
    markers: [{ kind: 'me', point: [121.6, 13.9] }, { kind: 'dropoff', point: [121.61, 13.91] }],
  }
  it('stays the same when a marker moves, changes when the trip changes', () => {
    const moved = { ...base, markers: [{ kind: 'me' as const, point: [121.605, 13.905] as [number, number] }, base.markers[1]!] }
    expect(fitKey(moved)).toBe(fitKey(base))
    expect(fitKey({ ...base, lines: [] })).not.toBe(fitKey(base))
    expect(fitKey({ ...base, markers: [base.markers[0]!] })).not.toBe(fitKey(base))
  })
  it('tilts like Sakto', () => expect(MAP_TILT).toEqual({ pitch: 55, bearing: -17 }))
})
