import { brand } from '@todago/config'
import { describe, expect, it } from 'vitest'
import { GLYPH_STACKS } from '../src/protocol.ts'
import { mapStyle, ROUTE_PAINT } from '../src/style.ts'

const fonts = (style: ReturnType<typeof mapStyle>) =>
  style.layers.flatMap((l) => (l.type === 'symbol' && Array.isArray(l.layout?.['text-font']) ? (l.layout['text-font'] as string[]) : []))

describe('mapStyle', () => {
  it("draws Sakto's map from the pack held in memory", () => {
    for (const mode of ['light', 'dark'] as const) {
      const s = mapStyle(mode)
      expect(s.sources.town).toEqual(expect.objectContaining({ type: 'vector', url: 'pmtiles://lucena' }))
      expect(s.glyphs).toBe('pack-glyphs://{fontstack}/{range}')
      const buildings = s.layers.find((l) => l.id === 'buildings')
      expect(buildings).toEqual(expect.objectContaining({ type: 'fill-extrusion', minzoom: 13 }))
      expect(s.layers.some((l) => l.id === 'pois')).toBe(true)
    }
  })

  it('only names fonts the pack carries', () => {
    const used = new Set(fonts(mapStyle('light')))
    expect(used.size).toBeGreaterThan(0)
    for (const f of used) expect(GLYPH_STACKS).toContain(f)
  })

  it('paints light and dark differently', () => {
    const bg = (m: 'light' | 'dark') => (mapStyle(m).layers[0] as unknown as { paint: Record<string, string> }).paint['background-color']
    expect(bg('light')).not.toBe(bg('dark'))
  })

  it('colours the route with the brand', () => {
    for (const m of ['light', 'dark'] as const) {
      expect(ROUTE_PAINT(m).route).toBe(brand.colors[m].primary)
      expect(ROUTE_PAINT(m).alt).toBe(brand.colors[m].muted)
      expect(ROUTE_PAINT(m).travelled).toBe(brand.colors[m].accent)
    }
  })
})
