// The admin map (spec §15): the town pack's map.pmtiles (Protomaps basemap v4) drawn in brand colours, and the
// live drivers and rides as GeoJSON. Plain functions, so they're tested without WebGL.
import { brand, type Mode } from '@todago/config'
import type { LiveDriverOut, LiveRideOut } from '@todago/contracts'
import type { FeatureCollection, LineString, Point } from 'geojson'
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'

export const LUCENA_CENTRE: [number, number] = [121.6172, 13.9318]
export const SOURCE_LAYERS = ['earth', 'water', 'landuse', 'roads', 'buildings', 'places'] as const
/** Fonts for place names (MapLibre needs glyph files; Protomaps hosts the ones its basemap names). */
const GLYPHS = 'https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf'

/**
 * Trike paint colours are facts about the vehicle, not brand colours: yellow uses the brand gold; green has no
 * brand token, so it is the one hex value here.
 */
export const TRIKE_COLORS: Record<'yellow' | 'green', string> = { yellow: brand.colors.light.gold, green: '#1f9d55' }

export const packMapUrl = (base: string) => `${base}/packs/lucena/map.pmtiles`

export function mapStyle(pmtilesUrl: string, mode: Mode): StyleSpecification {
  const c = brand.colors[mode]
  const src = { source: 'town' }
  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': c.surface } },
    { id: 'earth', type: 'fill', ...src, 'source-layer': 'earth', paint: { 'fill-color': c.bg } },
    { id: 'landuse', type: 'fill', ...src, 'source-layer': 'landuse', filter: ['in', ['get', 'kind'], ['literal', ['park', 'forest', 'wood', 'grass', 'farmland', 'cemetery']]], paint: { 'fill-color': c.primary, 'fill-opacity': 0.06 } },
    { id: 'water', type: 'fill', ...src, 'source-layer': 'water', paint: { 'fill-color': c.primary, 'fill-opacity': 0.22 } },
    { id: 'buildings', type: 'fill', ...src, 'source-layer': 'buildings', minzoom: 14, paint: { 'fill-color': c.line, 'fill-opacity': 0.7 } },
    {
      id: 'roads-casing',
      type: 'line',
      ...src,
      'source-layer': 'roads',
      paint: { 'line-color': c.line, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, ['match', ['get', 'kind'], ['highway', 'major_road'], 10, 6]] },
    },
    {
      id: 'roads',
      type: 'line',
      ...src,
      'source-layer': 'roads',
      paint: {
        'line-color': ['match', ['get', 'kind'], ['highway', 'major_road'], c.muted, c.surface],
        'line-opacity': ['match', ['get', 'kind'], ['highway', 'major_road'], 0.35, 1],
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 16, ['match', ['get', 'kind'], ['highway', 'major_road'], 7, 4]],
      },
    },
    {
      id: 'places',
      type: 'symbol',
      ...src,
      'source-layer': 'places',
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12 },
      paint: { 'text-color': c.muted, 'text-halo-color': c.bg, 'text-halo-width': 1.5 },
    },
  ]
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: { town: { type: 'vector', url: `pmtiles://${pmtilesUrl}`, attribution: '© OpenStreetMap contributors' } },
    layers,
  }
}

const trikeColor = (c: string): 'yellow' | 'green' => (c === 'green' ? 'green' : 'yellow')

export function driversGeo(drivers: LiveDriverOut[]): FeatureCollection<Point, { accountId: string; color: 'yellow' | 'green' }> {
  return {
    type: 'FeatureCollection',
    features: drivers.map((d, i) => ({ type: 'Feature', id: i, geometry: { type: 'Point', coordinates: d.point }, properties: { accountId: d.accountId, color: trikeColor(d.trikeColor) } })),
  }
}

export function ridesGeo(rides: LiveRideOut[]): FeatureCollection<LineString, { id: string; status: string }> {
  return {
    type: 'FeatureCollection',
    features: rides
      .filter((r) => r.dropoff)
      .map((r, i) => ({ type: 'Feature', id: i, geometry: { type: 'LineString', coordinates: [r.pickup.point, r.dropoff!.point] }, properties: { id: r.id, status: r.status } })),
  }
}
