// The one MapLibre wrapper (spec §15). Page tests replace this module: jsdom has no WebGL.
import type { FeatureCollection } from 'geojson'
import * as maplibregl from 'maplibre-gl'
import type { Map as MlMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Protocol } from 'pmtiles'
import { useEffect, useRef } from 'react'
import { apiBase } from '../../lib/env.ts'
import { loadThemePref, resolveMode, systemDark } from '../../lib/theme.ts'
import { LUCENA_CENTRE, mapStyle, packMapUrl } from './map.logic.ts'

export interface Overlay {
  id: string
  data: FeatureCollection
  kind: 'circle' | 'line' | 'fill'
  paint: Record<string, unknown>
}

export interface MapCanvasProps {
  overlays: Overlay[]
  center?: [number, number]
  zoom?: number
  label: string
  onFeatureClick?: (overlayId: string, properties: Record<string, unknown>) => void
  onMapClick?: (point: [number, number]) => void
  className?: string
}

let protocolAdded = false
function addProtocol() {
  if (protocolAdded) return
  maplibregl.addProtocol('pmtiles', new Protocol().tile)
  protocolAdded = true
}

export function MapCanvas({ overlays, center = LUCENA_CENTRE, zoom = 14, label, onFeatureClick, onMapClick, className }: MapCanvasProps) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MlMap | null>(null)
  const ready = useRef(false)
  const latest = useRef({ overlays, onFeatureClick, onMapClick })
  latest.current = { overlays, onFeatureClick, onMapClick }

  useEffect(() => {
    addProtocol()
    const m = new maplibregl.Map({
      container: box.current!,
      style: mapStyle(packMapUrl(apiBase()), resolveMode(loadThemePref(), systemDark())),
      center,
      zoom,
      attributionControl: { compact: true },
    })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.on('load', () => {
      ready.current = true
      sync(m, latest.current.overlays)
    })
    m.on('click', (e) => {
      const ids = latest.current.overlays.map((o) => `ov:${o.id}`).filter((id) => m.getLayer(id))
      const hit = ids.length ? m.queryRenderedFeatures(e.point, { layers: ids })[0] : undefined
      if (hit && latest.current.onFeatureClick) latest.current.onFeatureClick(hit.layer.id.slice(3), hit.properties ?? {})
      else latest.current.onMapClick?.([e.lngLat.lng, e.lngLat.lat])
    })
    map.current = m
    return () => {
      ready.current = false
      m.remove()
      map.current = null
    }
    // The map is made once; centre and zoom are only where it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (map.current && ready.current) sync(map.current, overlays)
  }, [overlays])

  return <div ref={box} role="region" aria-label={label} className={className ?? 'h-[560px] w-full overflow-hidden rounded-xl border border-line'} />
}

/** Adds, updates and removes overlay sources and layers to match `overlays`. */
function sync(m: MlMap, overlays: Overlay[]) {
  const want = new Set(overlays.map((o) => o.id))
  for (const layer of m.getStyle().layers) {
    if (layer.id.startsWith('ov:') && !want.has(layer.id.slice(3))) {
      m.removeLayer(layer.id)
      m.removeSource(layer.id)
    }
  }
  for (const o of overlays) {
    const id = `ov:${o.id}`
    const src = m.getSource(id) as maplibregl.GeoJSONSource | undefined
    if (src) src.setData(o.data)
    else {
      m.addSource(id, { type: 'geojson', data: o.data })
      m.addLayer({ id, type: o.kind, source: id, paint: o.paint } as maplibregl.LayerSpecification)
    }
  }
}
