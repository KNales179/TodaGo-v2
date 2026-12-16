// Swapping the light/dark style without losing TODA-GO's own layers.

export interface Restylable<S> {
  once(type: 'style.load', fn: () => void): unknown
  setStyle(style: S): unknown
}

/**
 * Swaps the style, then runs `after` once the new one has loaded. MapLibre diffs a style object and can fire
 * style.load before setStyle returns, so the listener goes on first.
 */
export function restyle<S>(m: Restylable<S>, style: S, after: () => void) {
  m.once('style.load', after)
  m.setStyle(style)
}
