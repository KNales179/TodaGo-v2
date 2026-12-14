// A town's boundary as closed rings of lon/lat points, and the "is this point in town?" check.
export type Ring = [number, number][]

const same = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9

/** Joins the boundary relation's way geometries (in any order and direction) into closed rings. Open leftovers are dropped. */
export function assembleRings(memberWays: [number, number][][]): Ring[] {
  const pool = memberWays.filter((w) => w.length >= 2).map((w) => [...w])
  const rings: Ring[] = []
  while (pool.length) {
    const ring = pool.shift()!
    let grew = true
    while (!same(ring[0], ring[ring.length - 1]) && grew) {
      grew = false
      const end = ring[ring.length - 1]
      for (let i = 0; i < pool.length; i++) {
        const w = pool[i]
        if (same(w[0], end)) ring.push(...w.slice(1))
        else if (same(w[w.length - 1], end)) ring.push(...w.slice(0, -1).reverse())
        else continue
        pool.splice(i, 1)
        grew = true
        break
      }
    }
    if (ring.length >= 4 && same(ring[0], ring[ring.length - 1])) rings.push(ring)
  }
  return rings
}

/** Even-odd test over all rings, so holes and separate islands both work. */
export function pointInBoundary(rings: Ring[], lon: number, lat: number): boolean {
  let inside = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}
