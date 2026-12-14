// Road names for a route's "via …" label: a small file beside roads.bin, keyed by OpenStreetMap way id.
// Packs built before it existed have none, and routes then go unnamed.
export interface RoadNames {
  /** Each name once. */
  names: string[]
  /** Pairs, by way id: way id, index into names. */
  ways: number[]
}

export function nameLookup(file: RoadNames | null): (wayId: number) => string | null {
  const byWay = new Map<number, string>()
  if (file) for (let i = 0; i + 1 < file.ways.length; i += 2) byWay.set(file.ways[i], file.names[file.ways[i + 1]])
  return (wayId) => byWay.get(wayId) ?? null
}
