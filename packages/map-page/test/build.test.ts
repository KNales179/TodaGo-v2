import { describe, expect, it } from 'vitest'
import { buildMapHtml } from '../build.ts'

describe('map.html', () => {
  it('is one self-contained page with the engine, its worker, the css and the page script', async () => {
    const html = await buildMapHtml()
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true)
    expect(html).toContain('id="map"')
    expect(html).toContain('.maplibregl-map') // the css, inlined
    expect(html).not.toMatch(/<script[^>]+src=/) // nothing fetched from outside
    expect(html.length).toBeLessThan(2.5 * 1024 * 1024)
  })
})
