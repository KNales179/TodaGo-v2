// Ported from Sakto (src/map/style.ts): the map's look, drawn entirely from the town pack's map file and fonts, which
// the app hands the page in memory (no network). TODA-GO's route colours come from the brand.
import type { MapOptions } from 'maplibre-gl'

export type StyleSpecification = Exclude<MapOptions['style'], string | undefined>
type Layer = StyleSpecification['layers'][number]

import { brand, type Mode as Theme } from '@todago/config'
import { CATEGORIES, GROUP_COLORS, MAP_KINDS, type Category } from './categories.ts'
import { markerId } from './poi-marker.ts'

export type { Theme }

type Ground = 'land' | 'built' | 'industrial' | 'school' | 'hospital' | 'park' | 'wood' | 'farm' | 'wetland' | 'sand' | 'building'
/**
 * Every color the map paints under its names and markers. The land is shaded by what it is used for, so the town has
 * a shape before any street can be read: built-up barangays, schools, hospitals, farms, woods and mangroves. Place,
 * road and marker names are checked against each of these (Sakto's tests/places/categories.test.ts).
 */
export const MAP_GROUNDS: Record<Theme, Record<Ground, string>> = {
  light: { land: '#e7e3d9', built: '#dfd9cc', industrial: '#dcd9e1', school: '#ebdfc3', hospital: '#efd9dc', park: '#d2e5c2', wood: '#c8dcb4', farm: '#e5e3cc', wetland: '#cfe2d7', sand: '#ede2c6', building: '#d8d0c1' },
  dark: { land: '#101830', built: '#141d38', industrial: '#161a33', school: '#1f1f37', hospital: '#231a31', park: '#14302a', wood: '#12342a', farm: '#16222c', wetland: '#13302f', sand: '#211f35', building: '#1d2747' },
}
// Lines and lettering. Trunk and primary roads are a pale gold (the brand's third color) so the national road and the
// avenues stand out zoomed out, and every road has an edge darker than the land around it.
const INKS = {
  light: { water: '#a9ccee', stream: '#97c0ea', main: '#fde4a3', mainEdge: '#d9a646', major: '#ffffff', majorEdge: '#c2b8a4', minor: '#ffffff', minorEdge: '#c8beab', service: '#faf8f3', rail: '#a39b8c', ferry: '#6f9fd3', place: '#0c1b3d', label: '#3a4256', river: '#255287', halo: '#f6f5f2' },
  dark: { water: '#173a6e', stream: '#1d4a85', main: '#7a6531', mainEdge: '#0a1022', major: '#3a4670', majorEdge: '#0a1022', minor: '#2c375e', minorEdge: '#0a1022', service: '#252f52', rail: '#46507a', ferry: '#3e6aa8', place: '#eef1f8', label: '#b4bed7', river: '#86aee6', halo: '#0a1022' },
}
/** TODA-GO's lines on the map: the route in the brand's primary, other ways muted, the travelled part in the accent. */
export function ROUTE_PAINT(mode: Theme) {
  const c = brand.colors[mode]
  return { route: c.primary, routeEdge: c.bg, alt: c.muted, altEdge: c.line, travelled: c.accent }
}

// Protomaps landuse kinds by the ground they are painted with, and the order they are drawn in: a school, hospital or
// park sits on top of the neighbourhood around it. Kinds not listed ('other') are left as plain land.
const LANDUSE: [Ground, number, string[]][] = [
  ['farm', 0, ['farmland', 'orchard']],
  ['wetland', 0, ['wetland']],
  ['wood', 1, ['wood', 'forest', 'scrub']],
  ['sand', 1, ['beach', 'sand']],
  ['built', 2, ['residential', 'commercial', 'retail', 'pedestrian', 'pier', 'platform']],
  ['industrial', 2, ['industrial', 'railway']],
  ['park', 3, ['park', 'garden', 'playground', 'pitch', 'grass', 'grassland', 'meadow', 'cemetery', 'golf_course']],
  ['school', 4, ['school', 'college', 'university', 'kindergarten']],
  ['hospital', 4, ['hospital']],
]
const width = (...stops: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as never
// Protomaps keeps line features (river centre-lines, cliffs) in the same layers as areas. A fill layer would
// close those lines into shapes and flood the land, so every fill is limited to polygons.
const POLYGONS = ['==', ['geometry-type'], 'Polygon'] as never
const LINES = ['==', ['geometry-type'], 'LineString'] as never
const polygonsWhere = (f: unknown) => ['all', POLYGONS, f] as never
const kindIs = (kind: string) => ['==', ['get', 'kind'], kind]
// Trunk and primary roads (the Maharlika Highway, the avenues) are drawn apart from the other main roads.
const MAIN = ['motorway', 'trunk', 'primary']
const isMain = ['any', kindIs('highway'), ['all', kindIs('major_road'), ['in', ['get', 'kind_detail'], ['literal', MAIN]]]]
const isMajor = ['all', kindIs('major_road'), ['!', ['in', ['get', 'kind_detail'], ['literal', MAIN]]]]
const isMinor = ['all', kindIs('minor_road'), ['!=', ['get', 'kind_detail'], 'service']]
const isService = ['all', kindIs('minor_road'), ['==', ['get', 'kind_detail'], 'service']]
// Widths in pixels at each zoom. Each edge is the road plus a pixel or two, so it shows as a thin outline.
const W = {
  main: width(10, 1.4, 12, 2.8, 14, 5, 16, 10.5, 18, 25),
  mainEdge: width(10, 2.6, 12, 4.4, 14, 7.2, 16, 13.5, 18, 29),
  major: width(11, 0.8, 12, 1.5, 14, 3.4, 16, 8, 18, 19),
  majorEdge: width(11, 1.5, 12, 2.6, 14, 5, 16, 10.5, 18, 23),
  minor: width(12, 0.5, 14, 1.8, 16, 5.6, 18, 14),
  minorEdge: width(12, 1, 14, 3, 16, 7.6, 18, 17),
  service: width(14, 0.6, 16, 2.6, 18, 7),
  serviceEdge: width(14, 1.2, 16, 3.8, 18, 9),
}
const road = (id: string, filter: unknown, color: string, lineWidth: never, minzoom = 0): Layer => ({
  id, type: 'line', source: 'town', 'source-layer': 'roads', minzoom, filter: filter as never,
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': lineWidth },
})
// A match on a place's kind, with the kinds that share a value in one branch (categories.ts).
function byKind<T extends string | number>(pick: (c: Category) => T, fallback: T) {
  const branches = new Map<T, string[]>()
  for (const kind of MAP_KINDS) {
    const v = pick(CATEGORIES[kind])
    branches.set(v, [...(branches.get(v) ?? []), kind])
  }
  return ['match', ['get', 'kind'], ...[...branches].flatMap(([v, kinds]) => [kinds, v]), fallback] as never
}

/** The map file is the in-memory PMTiles source `lucena`; fonts come through the page's `pack-glyphs` protocol. */
export function mapStyle(theme: Theme): StyleSpecification {
  const G = MAP_GROUNDS[theme]
  const I = INKS[theme]
  // Lucena is ranked 10, barangays 2 to 7, puroks and subdivisions 1.
  const rank = ['coalesce', ['get', 'population_rank'], 0]
  return {
    version: 8,
    glyphs: 'pack-glyphs://{fontstack}/{range}',
    sources: { town: { type: 'vector', url: 'pmtiles://lucena', attribution: '© OpenStreetMap contributors · Protomaps' } },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': G.land } },
      { id: 'earth', type: 'fill', source: 'town', 'source-layer': 'earth', filter: POLYGONS, paint: { 'fill-color': G.land } },
      { id: 'landuse', type: 'fill', source: 'town', 'source-layer': 'landuse',
        filter: polygonsWhere(['in', ['get', 'kind'], ['literal', LANDUSE.flatMap(([, , kinds]) => kinds)]]),
        layout: { 'fill-sort-key': ['match', ['get', 'kind'], ...LANDUSE.flatMap(([, order, kinds]) => [kinds, order]), 0] as never },
        paint: { 'fill-color': ['match', ['get', 'kind'], ...LANDUSE.flatMap(([ground, , kinds]) => [kinds, G[ground]]), G.land] as never } },
      { id: 'water', type: 'fill', source: 'town', 'source-layer': 'water', filter: POLYGONS, paint: { 'fill-color': I.water } },
      { id: 'waterways', type: 'line', source: 'town', 'source-layer': 'water', filter: LINES,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': I.stream, 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 10, ['match', ['get', 'kind'], 'river', 0.9, 0.4], 14, ['match', ['get', 'kind'], 'river', 3, 1], 18, ['match', ['get', 'kind'], 'river', 12, 4]] as never } },
      { id: 'ferry', type: 'line', source: 'town', 'source-layer': 'roads', filter: kindIs('ferry') as never,
        paint: { 'line-color': I.ferry, 'line-width': width(10, 1, 16, 2), 'line-dasharray': [2.5, 2] } },
      // Every road's edge first, then every road on top, so crossings join cleanly.
      road('roads-service-casing', isService, I.minorEdge, W.serviceEdge, 14),
      road('roads-minor-casing', isMinor, I.minorEdge, W.minorEdge),
      road('roads-major-casing', isMajor, I.majorEdge, W.majorEdge),
      road('roads-main-casing', isMain, I.mainEdge, W.mainEdge),
      road('roads-service', isService, I.service, W.service, 14),
      road('roads-minor', isMinor, I.minor, W.minor),
      road('roads-major', isMajor, I.major, W.major),
      road('roads-main', isMain, I.main, W.main),
      { id: 'rail', type: 'line', source: 'town', 'source-layer': 'roads', minzoom: 11, filter: kindIs('rail') as never,
        paint: { 'line-color': I.rail, 'line-width': width(11, 0.8, 14, 1.4, 18, 3) } },
      // Flat footprints from zoom 13 give the town centre its grain; they rise to full height by zoom 15.
      { id: 'buildings', type: 'fill-extrusion', source: 'town', 'source-layer': 'buildings', minzoom: 13, filter: POLYGONS,
        paint: {
          'fill-extrusion-color': G.building,
          'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 15, ['coalesce', ['get', 'height'], 6]] as never,
          'fill-extrusion-base': ['interpolate', ['linear'], ['zoom'], 13, 0, 15, ['coalesce', ['get', 'min_height'], 0]] as never,
          'fill-extrusion-opacity': 0.92,
        } },
      // Names from here on. Later layers win a crowded spot: rivers give way to places, places to streets, streets to barangays.
      { id: 'water-labels', type: 'symbol', source: 'town', 'source-layer': 'water', minzoom: 12,
        filter: ['all', LINES, ['has', 'name'], kindIs('river')] as never,
        layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12,
          'text-letter-spacing': 0.08, 'text-max-angle': 30 },
        paint: { 'text-color': I.river, 'text-halo-color': I.halo, 'text-halo-width': 1.25 } },
      // Shops, food, banks and the like: a category marker with the name beside it, from the map file's own POIs.
      { id: 'pois', type: 'symbol', source: 'town', 'source-layer': 'pois',
        // A place appears one zoom level before Protomaps' min_zoom for it, so the big ones show at the opening view.
        filter: ['all', ['has', 'name'], ['in', ['get', 'kind'], ['literal', MAP_KINDS]], ['>=', ['zoom'], ['-', ['coalesce', ['get', 'min_zoom'], 16], 1]]] as never,
        layout: {
          'icon-image': byKind((c) => markerId(c.group, c.icon, theme), markerId('civic', 'dot', theme)),
          'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.72, 16, 0.86, 18, 1] as never,
          // Bigger places first (Protomaps' min_zoom), then landmarks people give as directions (malls, markets, hospitals).
          'symbol-sort-key': ['+', ['*', 10, ['coalesce', ['get', 'min_zoom'], 16]], byKind((c) => c.rank, 3)] as never,
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Medium'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10.5, 17, 12] as never,
          'text-max-width': 8,
          'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
          'text-radial-offset': 0.95,
          'text-justify': 'auto',
          'text-optional': true,
        },
        paint: {
          'text-color': byKind((c) => GROUP_COLORS[theme][c.group].text, GROUP_COLORS[theme].civic.text),
          'text-halo-color': I.halo,
          'text-halo-width': 1.5,
        } },
      // Street names. The main roads are named as soon as the map file names them (zoom 12) and win a crowded spot;
      // side streets and the railway follow from zoom 14. Names along a line keep one size: a size that grows with
      // the zoom fits a third fewer of them.
      { id: 'road-labels', type: 'symbol', source: 'town', 'source-layer': 'roads', minzoom: 12,
        filter: ['all', ['has', 'name'], ['any', isMain, isMajor, ['all', ['any', kindIs('minor_road'), kindIs('rail')], ['>=', ['zoom'], 14]]]] as never,
        layout: { 'symbol-placement': 'line', 'symbol-sort-key': ['case', isMain, 0, isMajor, 1, 2] as never, 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12 },
        paint: { 'text-color': I.label, 'text-halo-color': I.halo, 'text-halo-width': 1.5 } },
      // Barangays win over the puroks and subdivisions inside them. The town's own name, in capitals, anchors the view
      // zoomed out and steps aside at street level (zoom 14), where it would push out the barangay and landmark names.
      { id: 'place-labels', type: 'symbol', source: 'town', 'source-layer': 'places',
        filter: ['all', ['in', ['get', 'kind'], ['literal', ['locality', 'neighbourhood', 'macrohood']]], ['any', ['<', rank, 8], ['<', ['zoom'], 14]]] as never,
        layout: {
          'symbol-sort-key': ['-', 0, rank] as never,
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Medium'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 11, ['step', rank, 11, 2, 12, 5, 13, 8, 15], 16, ['step', rank, 13, 2, 14.5, 5, 15.5, 8, 19]] as never,
          'text-transform': ['step', rank, 'none', 8, 'uppercase'] as never,
          'text-letter-spacing': ['step', rank, 0, 8, 0.12] as never,
          'text-max-width': 8,
        },
        paint: { 'text-color': ['step', rank, I.label, 2, I.place] as never, 'text-halo-color': I.halo, 'text-halo-width': 2 } },
    ],
  }
}
