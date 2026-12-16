// The map page: runs inside the app's WebView (native) or an iframe (web). It draws nothing until the app has handed
// it the pack's map file and fonts, then shows the latest view the app sent. Built into map.html by build.ts.
import { ARROW_PIN, brand } from '@todago/config'
import { addProtocol, AttributionControl, LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
import { PMTiles, Protocol, type RangeResponse, type Source } from 'pmtiles'
import { drawMarker, parseMarkerId } from './poi-marker.ts'
import { createAssembler, fitKey, MAP_FILES, MAP_TILT, type HostMsg, type LngLat, type MapMarker, type MapViewState, type PageMsg } from './protocol.ts'
import { restyle } from './restyle.ts'
import { mapStyle, ROUTE_PAINT } from './style.ts'

declare const __WORKER__: string

const LINES = 'todago-lines'
const BOUNDS: [[number, number], [number, number]] = [
  [121.48, 13.7],
  [121.77, 14.05],
]

type Bridge = { postMessage(data: string): void }
function post(msg: PageMsg) {
  const native = (window as unknown as { ReactNativeWebView?: Bridge }).ReactNativeWebView
  if (native) native.postMessage(JSON.stringify(msg))
  else window.parent.postMessage(msg, '*')
}

/** The pack's map file, read from memory. */
class MemorySource implements Source {
  private bytes: Uint8Array
  constructor(bytes: Uint8Array) {
    this.bytes = bytes
  }
  getKey() {
    return 'lucena'
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const part = this.bytes.slice(offset, offset + length)
    return { data: part.buffer }
  }
}

const files = new Map<string, Uint8Array>()
const assembler = createAssembler()
let map: MapLibre | null = null
let latest: MapViewState | null = null
let shownMode: MapViewState['mode'] | null = null
let shownFit = ''
let shownTilt: boolean | null = null
let markers: Marker[] = []

function lineData(view: MapViewState) {
  return {
    type: 'FeatureCollection' as const,
    features: view.lines.map((l) => ({ type: 'Feature' as const, properties: { role: l.role }, geometry: { type: 'LineString' as const, coordinates: l.coords } })),
  }
}

/** TODA-GO's lines, under the first label layer so street names stay readable. Safe to call again. */
function addLines(m: MapLibre, view: MapViewState) {
  if (m.getSource(LINES)) return
  const p = ROUTE_PAINT(view.mode)
  m.addSource(LINES, { type: 'geojson', data: lineData(view), lineMetrics: true })
  const under = m.getStyle().layers.find((l) => l.type === 'symbol')?.id
  const role = (r: string) => ['==', ['get', 'role'], r] as never
  const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
  m.addLayer({ id: `${LINES}-alt`, type: 'line', source: LINES, filter: role('alt'), layout, paint: { 'line-color': p.alt, 'line-width': 5, 'line-dasharray': [1.5, 1.5] } }, under)
  m.addLayer({ id: `${LINES}-route-edge`, type: 'line', source: LINES, filter: role('route'), layout, paint: { 'line-color': p.routeEdge, 'line-width': 10 } }, under)
  m.addLayer({ id: `${LINES}-route`, type: 'line', source: LINES, filter: role('route'), layout, paint: { 'line-color': p.route, 'line-width': 6 } }, under)
  m.addLayer({ id: `${LINES}-travelled`, type: 'line', source: LINES, filter: role('travelled'), layout, paint: { 'line-color': p.travelled, 'line-width': 6 } }, under)
}

function markerElement(kind: MapMarker['kind'], mode: MapViewState['mode']): HTMLElement {
  const c = brand.colors[mode]
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  if (kind === 'me') {
    el.style.cssText = `width:16px;height:16px;border-radius:50%;background:${c.primary};border:3px solid ${c.bg};box-shadow:0 0 0 8px ${c.primary}33`
  } else if (kind === 'pickup') {
    el.style.cssText = `width:18px;height:18px;border-radius:50%;background:${c.bg};border:5px solid ${c.primary};box-sizing:border-box`
  } else if (kind === 'trike') {
    el.style.cssText = `width:22px;height:22px;border-radius:6px;background:${c.gold};border:2px solid ${c.ink};box-sizing:border-box`
  } else {
    // Drop-off: the Arrow Pin, its tip on the point.
    el.innerHTML = `<svg width="28" height="34" viewBox="${ARROW_PIN.viewBox}"><path d="${ARROW_PIN.left}" fill="${c.primary}"/><path d="${ARROW_PIN.right}" fill="${c.accent}"/></svg>`
  }
  return el
}

function showMarkers(m: MapLibre, view: MapViewState) {
  for (const mk of markers) mk.remove()
  markers = view.markers.map((mk) =>
    new Marker({ element: markerElement(mk.kind, view.mode), anchor: mk.kind === 'dropoff' ? 'bottom' : 'center' }).setLngLat(mk.point).addTo(m),
  )
}

function fit(m: MapLibre, view: MapViewState, first: boolean) {
  const points: LngLat[] = [...view.markers.map((mk) => mk.point), ...view.lines.flatMap((l) => l.coords)]
  if (points.length < 2) {
    m.jumpTo({ center: points[0] ?? view.centre, zoom: 15 })
    return
  }
  const b = new LngLatBounds(points[0], points[0])
  for (const p of points) b.extend(p)
  m.fitBounds(b, { padding: 48, maxZoom: 16, duration: first ? 0 : 400 })
}

function draw(m: MapLibre, view: MapViewState) {
  ;(m.getSource(LINES) as GeoJSONSource | undefined)?.setData(lineData(view))
  showMarkers(m, view)
  const key = fitKey(view)
  if (key !== shownFit) {
    fit(m, view, shownFit === '')
    shownFit = key
  }
  if (view.tilt !== shownTilt) {
    const t = view.tilt ? MAP_TILT : { pitch: 0, bearing: 0 }
    if (shownTilt === null) m.jumpTo(t)
    else m.easeTo({ ...t, duration: 600 })
    shownTilt = view.tilt
  }
}

function apply(view: MapViewState) {
  const m = map
  if (!m) return
  if (shownMode !== null && view.mode !== shownMode) {
    // Light/dark flip: the new style drops our lines, so add them back once it has loaded, then draw the latest view.
    shownMode = view.mode
    restyle(m, mapStyle(view.mode), () => {
      const now = latest ?? view
      addLines(m, now)
      draw(m, now)
    })
    return
  }
  shownMode = view.mode
  draw(m, view)
}

function start(view: MapViewState) {
  setWorkerUrl(URL.createObjectURL(new Blob([__WORKER__], { type: 'text/javascript' })))
  const protocol = new Protocol()
  protocol.add(new PMTiles(new MemorySource(files.get('map.pmtiles')!)))
  addProtocol('pmtiles', protocol.tile)
  addProtocol('pack-glyphs', async (params) => {
    // pack-glyphs://Noto Sans Regular/0-255 → glyph-noto-sans-regular-0-255.pbf; an unknown range is empty.
    const [stack = '', range = ''] = decodeURIComponent(params.url.slice('pack-glyphs://'.length)).split('/')
    const name = `glyph-${stack.toLowerCase().replace(/\s+/g, '-')}-${range}.pbf`
    const bytes = files.get(name)
    return { data: bytes ? bytes.slice().buffer : new ArrayBuffer(0) }
  })
  const m = new MapLibre({
    container: 'map',
    style: mapStyle(view.mode),
    center: view.centre,
    zoom: 15,
    maxPitch: 70,
    maxBounds: BOUNDS,
    attributionControl: false,
  })
  map = m
  m.addControl(new AttributionControl({ compact: true }), 'top-left')
  const ratio = Math.min(3, Math.max(2, Math.round(devicePixelRatio || 1)))
  m.setMissingStyleImageResolver((id) => {
    const mk = parseMarkerId(id)
    if (mk && !m.hasImage(id)) m.addImage(id, drawMarker(mk.group, mk.icon, mk.theme, ratio), { pixelRatio: ratio })
  })
  m.on('click', (e) => post({ t: 'press', point: [e.lngLat.lng, e.lngLat.lat] }))
  m.on('error', (e) => post({ t: 'error', message: String(e.error?.message ?? 'map error') }))
  m.once('load', () => {
    shownMode = view.mode
    addLines(m, latest ?? view)
    apply(latest ?? view)
    post({ t: 'loaded' })
  })
}

function receive(msg: HostMsg) {
  try {
    if (msg.t === 'view') {
      latest = msg.view
      if (map) apply(msg.view)
      else if (MAP_FILES.every((n) => files.has(n))) start(msg.view)
      return
    }
    const file = assembler.add(msg)
    if (!file) return
    files.set(file.name, file.bytes)
    if (!map && latest && MAP_FILES.every((n) => files.has(n))) start(latest)
  } catch (err) {
    post({ t: 'error', message: (err as Error).message })
  }
}

;(window as unknown as { __todago: { receive(m: HostMsg): void } }).__todago = { receive }
window.addEventListener('message', (e: MessageEvent) => {
  if (e.data && typeof e.data === 'object' && 't' in e.data) receive(e.data as HostMsg)
})
post({ t: 'ready' })
