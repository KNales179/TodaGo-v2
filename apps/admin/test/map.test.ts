import { brand } from '@todago/config'
import { describe, expect, it } from 'vitest'
import { driversGeo, LUCENA_CENTRE, mapStyle, packMapUrl, ridesGeo, SOURCE_LAYERS } from '../src/features/map/map.logic.ts'

describe('map style', () => {
  it('reads the pack over pmtiles and draws each basemap layer', () => {
    const s = mapStyle('http://api.test/packs/lucena/map.pmtiles', 'light')
    expect(s.sources.town).toEqual({ type: 'vector', url: 'pmtiles://http://api.test/packs/lucena/map.pmtiles', attribution: expect.stringContaining('OpenStreetMap') })
    const used = new Set(s.layers.map((l) => ('source-layer' in l ? l['source-layer'] : null)).filter(Boolean))
    for (const sl of SOURCE_LAYERS) expect(used.has(sl), sl).toBe(true)
  })

  it('uses the brand colours for the mode', () => {
    const bgOf = (m: 'light' | 'dark') => (mapStyle('x', m).layers.find((l) => l.id === 'background') as { paint: { 'background-color': string } }).paint['background-color']
    expect(bgOf('light')).toBe(brand.colors.light.surface)
    expect(bgOf('dark')).toBe(brand.colors.dark.surface)
  })

  it('finds the pack map file on the API', () => {
    expect(packMapUrl('http://api.test')).toBe('http://api.test/packs/lucena/map.pmtiles')
    expect(LUCENA_CENTRE).toEqual([121.6172, 13.9318])
  })
})

describe('live layers', () => {
  const d = (over: Record<string, unknown>) => ({ accountId: 'd1', name: 'Ben', plate: 'ABC 1', trikeColor: 'yellow', point: [121.6, 13.9] as [number, number], capacityUsed: 1, capacityTotal: 4, lastSeenAt: '2026-12-14T08:00:00Z', ...over })
  it('turns drivers into points with their trike colour', () => {
    const fc = driversGeo([d({}), d({ accountId: 'd2', trikeColor: 'green', point: [121.61, 13.91] })])
    expect(fc.features).toHaveLength(2)
    expect(fc.features[0]).toMatchObject({ type: 'Feature', id: 0, geometry: { type: 'Point', coordinates: [121.6, 13.9] }, properties: { accountId: 'd1', color: 'yellow' } })
    expect(fc.features[1]!.properties.color).toBe('green')
  })
  it('an unknown trike colour shows as yellow', () => expect(driversGeo([d({ trikeColor: 'purple' })]).features[0]!.properties.color).toBe('yellow'))
  it('turns rides into pickup–drop-off lines and skips rides without a drop-off', () => {
    const fc = ridesGeo([
      { id: 'r1', status: 'assigned', pickup: { point: [1, 2], label: 'A' }, dropoff: { point: [3, 4], label: 'B' }, driverAccountId: null },
      { id: 'r2', status: 'requested', pickup: { point: [1, 2], label: 'A' }, dropoff: null, driverAccountId: null },
    ])
    expect(fc.features).toEqual([{ type: 'Feature', id: 0, geometry: { type: 'LineString', coordinates: [[1, 2], [3, 4]] }, properties: { id: 'r1', status: 'assigned' } }])
  })
})
