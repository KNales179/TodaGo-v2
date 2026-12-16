import { MAP_FILES } from '@todago/map-page/protocol'
import { describe, expect, it } from 'vitest'
import { fileMessages, injectCall, viewState } from '../src/features/map/map-host.logic.ts'

describe('map host', () => {
  it('builds the view the page draws', () => {
    expect(viewState({ centre: [121.6, 13.9] }, 'dark', true)).toEqual({ mode: 'dark', tilt: true, centre: [121.6, 13.9], lines: [], markers: [] })
    const markers = [{ point: [1, 2] as [number, number], kind: 'me' as const }]
    expect(viewState({ centre: [1, 2], markers }, 'light', false).markers).toBe(markers)
  })

  it('sends every map file, chunked', () => {
    const files = Object.fromEntries(MAP_FILES.map((n) => [n, 'QUJD']))
    const msgs = fileMessages(files)
    expect(new Set(msgs.map((m) => (m.t === 'chunk' ? m.name : '')))).toEqual(new Set(MAP_FILES))
  })

  it('refuses to start without a map file', () => {
    const files = Object.fromEntries(MAP_FILES.slice(1).map((n) => [n, 'QUJD']))
    expect(() => fileMessages(files)).toThrow('map file missing: map.pmtiles')
  })

  it('wraps a message for injectJavaScript', () => {
    const call = injectCall({ t: 'view', view: viewState({ centre: [1, 2] }, 'light', false) })
    expect(call.startsWith('window.__todago&&window.__todago.receive(')).toBe(true)
    expect(call.endsWith(');true;')).toBe(true)
    const json = call.slice('window.__todago&&window.__todago.receive('.length, -');true;'.length)
    expect(JSON.parse(json).view.centre).toEqual([1, 2])
  })
})
