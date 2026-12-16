// Ported from Sakto (src/map/poi-marker.ts).
// The map's place markers: a colored circle with a white icon, a ring that lifts it off the roads, and a soft
// shadow. Painted on demand (MapLibre asks for each image name the style uses), so they cost no download.
import { GLYPHS, type IconKey } from './icons.ts'
import { GROUP_COLORS, MARKER_RING, type Group } from './categories.ts'
import type { Mode as Theme } from '@todago/config'

const PREFIX = 'sakto-poi-'

export const markerId = (group: Group, icon: IconKey, theme: Theme) => `${PREFIX}${group}-${icon}-${theme}`

export function parseMarkerId(id: string): { group: Group; icon: IconKey; theme: Theme } | null {
  if (!id.startsWith(PREFIX)) return null
  const [group, icon, theme] = id.slice(PREFIX.length).split('-')
  if (!(theme === 'light' || theme === 'dark')) return null
  if (!(group in GROUP_COLORS[theme]) || !(icon in GLYPHS)) return null
  return { group: group as Group, icon: icon as IconKey, theme }
}

/** Sizes in CSS pixels at icon-size 1: a 20 px marker in a 26 px image, leaving room for the shadow. */
const BOX = 26
const OUTER = 10
const INNER = 8.5
const GLYPH = 12

/** Paints one marker at `ratio` device pixels per CSS pixel. Browser only (canvas + Path2D). */
export function drawMarker(group: Group, icon: IconKey, theme: Theme, ratio = 2): ImageData {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = BOX * ratio
  const ctx = canvas.getContext('2d')!
  ctx.scale(ratio, ratio)
  const mid = BOX / 2
  const colors = GROUP_COLORS[theme][group]

  // Ring, carrying the shadow (shadow offsets and blur are in device pixels, outside the transform).
  ctx.save()
  ctx.shadowColor = theme === 'dark' ? 'rgba(0, 0, 0, 0.55)' : 'rgba(12, 27, 61, 0.32)'
  ctx.shadowBlur = 2.5 * ratio
  ctx.shadowOffsetY = 0.75 * ratio
  ctx.beginPath()
  ctx.arc(mid, mid, OUTER, 0, Math.PI * 2)
  ctx.fillStyle = MARKER_RING[theme]
  ctx.fill()
  ctx.restore()

  ctx.beginPath()
  ctx.arc(mid, mid, INNER, 0, Math.PI * 2)
  ctx.fillStyle = colors.fill
  ctx.fill()

  ctx.translate(mid - GLYPH / 2, mid - GLYPH / 2)
  ctx.scale(GLYPH / 24, GLYPH / 24)
  ctx.fillStyle = colors.glyph
  for (const part of GLYPHS[icon]) ctx.fill(new Path2D(part.d), part.evenodd ? 'evenodd' : 'nonzero')
  return ctx.getImageData(0, 0, canvas.width, canvas.height)
}
