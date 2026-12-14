// The road network as one compact binary file ("roads.bin"), shared by the pack build (encode) and the app (decode).
//
// Layout, little-endian, every section 4-byte aligned:
//   header   'SKG1' · u32 version · u32 nodeCount · u32 edgeCount · u32 coordCount
//   nodes    i32[2·nodeCount]      lon, lat in microdegrees
//   first    u32[nodeCount+1]      CSR: directed edges out of node i are first[i] .. first[i+1]-1
//   from, to u32[edgeCount] each
//   len      f32[edgeCount]        real length, metres
//   cost     f32[edgeCount]        length × the road's cost factor
//   gStart   u32[edgeCount]        index of the edge's first point in the coordinate pool
//   gCount   u32[edgeCount]        number of points
//   wayId    u32[edgeCount]        OSM way id
//   flags    u8[edgeCount]         bit 0: geometry is stored the other way round (the reverse of a two-way road)
//                                  bit 1: a pickup road (a tricycle picks passengers up here; older files have none)
//   coords   i32[2·coordCount]     the shared coordinate pool, microdegrees
import { lineLengthM } from '../geo/distance.ts'

export interface GraphInputEdge {
  from: number
  to: number
  coords: [number, number][]
  oneway: 0 | 1 | -1
  costFactor: number
  wayId: number
  /** A road a tricycle picks passengers up on (see tricycleRule). */
  pickup?: boolean
}

export interface GraphInput {
  nodes: [number, number][]
  edges: GraphInputEdge[]
}

export interface Graph {
  nodeCount: number
  edgeCount: number
  nodeLon(i: number): number
  nodeLat(i: number): number
  firstEdge: Uint32Array
  edgeFrom: Uint32Array
  edgeTo: Uint32Array
  edgeLenM: Float32Array
  edgeCost: Float32Array
  edgeWayId: Uint32Array
  /** The other direction of the same two-way road, or -1. */
  edgeTwin: Int32Array
  /** The edge's points, oriented from → to. */
  edgeGeom(e: number): [number, number][]
  /** Whether a passenger can be picked up on this road. */
  edgePickup(e: number): boolean
}

const MAGIC = 0x31474b53 // 'SKG1' read as little-endian u32
const VERSION = 1
const micro = (d: number) => Math.round(d * 1e6)
const pad4 = (n: number) => (n + 3) & ~3

interface Directed {
  from: number
  to: number
  len: number
  cost: number
  gStart: number
  gCount: number
  wayId: number
  reversed: boolean
  pickup: boolean
}

export function encodeGraph(input: GraphInput): ArrayBuffer {
  const pool: number[] = []
  const directed: Directed[] = []
  for (const e of input.edges) {
    const gStart = pool.length / 2
    for (const [lon, lat] of e.coords) pool.push(micro(lon), micro(lat))
    const len = lineLengthM(e.coords)
    const base = { len, cost: len * e.costFactor, gStart, gCount: e.coords.length, wayId: e.wayId, pickup: !!e.pickup }
    if (e.oneway !== -1) directed.push({ ...base, from: e.from, to: e.to, reversed: false })
    if (e.oneway !== 1) directed.push({ ...base, from: e.to, to: e.from, reversed: true })
  }
  directed.sort((a, b) => a.from - b.from)

  const n = input.nodes.length
  const m = directed.length
  const c = pool.length / 2
  const bytes = 20 + 8 * n + 4 * (n + 1) + 4 * m * 7 + pad4(m) + 8 * c
  const buf = new ArrayBuffer(bytes)
  const dv = new DataView(buf)
  let o = 0
  const u32 = (v: number) => (dv.setUint32(o, v, true), (o += 4))
  const i32 = (v: number) => (dv.setInt32(o, v, true), (o += 4))
  const f32 = (v: number) => (dv.setFloat32(o, v, true), (o += 4))

  u32(MAGIC), u32(VERSION), u32(n), u32(m), u32(c)
  for (const [lon, lat] of input.nodes) i32(micro(lon)), i32(micro(lat))
  let k = 0
  for (let i = 0; i <= n; i++) {
    while (k < m && directed[k].from < i) k++
    u32(k)
  }
  for (const d of directed) u32(d.from)
  for (const d of directed) u32(d.to)
  for (const d of directed) f32(d.len)
  for (const d of directed) f32(d.cost)
  for (const d of directed) u32(d.gStart)
  for (const d of directed) u32(d.gCount)
  for (const d of directed) u32(d.wayId)
  for (const d of directed) dv.setUint8(o++, (d.reversed ? 1 : 0) | (d.pickup ? 2 : 0))
  o = pad4(o)
  for (const v of pool) i32(v)
  return buf
}

export function decodeGraph(buf: ArrayBuffer): Graph {
  const dv = new DataView(buf)
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('Not a Sakto road graph (bad magic)')
  if (dv.getUint32(4, true) !== VERSION) throw new Error(`Unsupported road graph version ${dv.getUint32(4, true)}`)
  const n = dv.getUint32(8, true)
  const m = dv.getUint32(12, true)
  const c = dv.getUint32(16, true)
  let o = 20
  const take = <T>(make: (b: ArrayBuffer, off: number, len: number) => T, count: number, size: number): T => {
    const v = make(buf, o, count)
    o += count * size
    return v
  }
  const nodes = take((b, off, len) => new Int32Array(b, off, len), 2 * n, 4)
  const firstEdge = take((b, off, len) => new Uint32Array(b, off, len), n + 1, 4)
  const edgeFrom = take((b, off, len) => new Uint32Array(b, off, len), m, 4)
  const edgeTo = take((b, off, len) => new Uint32Array(b, off, len), m, 4)
  const edgeLenM = take((b, off, len) => new Float32Array(b, off, len), m, 4)
  const edgeCost = take((b, off, len) => new Float32Array(b, off, len), m, 4)
  const gStart = take((b, off, len) => new Uint32Array(b, off, len), m, 4)
  const gCount = take((b, off, len) => new Uint32Array(b, off, len), m, 4)
  const edgeWayId = take((b, off, len) => new Uint32Array(b, off, len), m, 4)
  const flags = take((b, off, len) => new Uint8Array(b, off, len), m, 1)
  o = pad4(o)
  const pool = take((b, off, len) => new Int32Array(b, off, len), 2 * c, 4)

  // Pair up the two directions of each two-way road: same geometry, opposite ends.
  const edgeTwin = new Int32Array(m).fill(-1)
  for (let e = 0; e < m; e++) {
    if (edgeTwin[e] !== -1) continue
    const back = edgeTo[e]
    for (let x = firstEdge[back]; x < firstEdge[back + 1]; x++) {
      if (x !== e && edgeTo[x] === edgeFrom[e] && gStart[x] === gStart[e]) {
        edgeTwin[e] = x
        edgeTwin[x] = e
        break
      }
    }
  }

  return {
    nodeCount: n,
    edgeCount: m,
    nodeLon: (i) => nodes[2 * i] / 1e6,
    nodeLat: (i) => nodes[2 * i + 1] / 1e6,
    firstEdge,
    edgeFrom,
    edgeTo,
    edgeLenM,
    edgeCost,
    edgeWayId,
    edgeTwin,
    edgeGeom(e) {
      const out: [number, number][] = []
      const s = gStart[e]
      for (let k = 0; k < gCount[e]; k++) out.push([pool[2 * (s + k)] / 1e6, pool[2 * (s + k) + 1] / 1e6])
      return flags[e] & 1 ? out.reverse() : out
    },
    edgePickup: (e) => (flags[e] & 2) !== 0,
  }
}
