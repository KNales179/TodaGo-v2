// Offline place search over the pack's places.json: prefix and typo-tolerant, with Brgy./Bgy. read as Barangay.
// A place is found by its name, its other names, what it is in English or Filipino ("botika"), and where it is
// (its branch or street: "jollibee sm"). Among equal matches the one nearest the rider comes first.
import MiniSearch from 'minisearch'
import { haversineM } from '../geo/distance.ts'
import { categoryOf } from '../places/categories.ts'

export interface Place {
  name: string
  kind: string
  lon: number
  lat: number
  alt?: string[]
  /** Where it is: its branch, its street, or the nearest named street. */
  near?: string
}

const ALIASES: Record<string, string> = { brgy: 'barangay', bgy: 'barangay', brg: 'barangay', st: 'street', ave: 'avenue', sto: 'santo', sta: 'santa' }

export function normalize(term: string): string {
  const t = term
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
  return ALIASES[t] ?? t
}

// Places people head for rank above the things around them (parking, offices inside a mall).
const KIND_BOOST: Record<string, number> = {
  barangay: 2, neighbourhood: 1.8, quarter: 1.8, suburb: 1.8, village: 1.8, mall: 1.8, hospital: 1.6, school: 1.4, college: 1.5,
  university: 1.5, marketplace: 1.6, bus_station: 1.3, transportation: 1.3, place_of_worship: 1.3, townhall: 1.3, park: 1.3,
  parking: 0.5, parking_entrance: 0.4, atm: 0.6, toilets: 0.4,
}

// A result this far from the rider counts half as much as one beside them: enough to put the nearest of several
// same-named branches first, not enough to bury a better match across town.
const HALF_AT_KM = 5

const tokenize = MiniSearch.getDefault('tokenize') as (text: string) => string[]

// What a place is found by: its name, then the words its other names and what it is ("Pharmacy", "Botika")
// add. Each word once, and all in one field, so a word weighs the same wherever it came from: "gas station" or
// "palengke" lists the nearest, whatever each is called, and an old name adds words, not weight.
function searchText(p: Place): string {
  const c = categoryOf(p.kind)
  const own = new Set(tokenize(p.name).map(normalize))
  const extra = [...(p.alt ?? []), c.en, c.fil].flatMap(tokenize).filter((w) => {
    const n = normalize(w)
    if (!n || own.has(n)) return false
    own.add(n)
    return true
  })
  return [p.name, ...extra].join(' ')
}

export function buildSearch(places: Place[]) {
  const ms = new MiniSearch<Place & { id: number; text: string }>({
    fields: ['text', 'near'],
    storeFields: ['name', 'kind', 'lon', 'lat', 'near'],
    processTerm: (t) => normalize(t) || null,
    // Only the word still being typed may be the start of a longer one; a finished word matches itself (or a typo
    // of itself), so "gas station" doesn't favour a "Gasoline Station" for also matching "gas…". Words of three
    // letters are too short to guess typos in: "atm" is not "at".
    // b: 0 scores a word found in a long name the same as in a short one, so "Jollibee Agora" 600 m away isn't
    // ranked under a plain "Jollibee" twice as far. What a place is (a mall over its parking) and how near it is decide.
    searchOptions: {
      prefix: (_term, i, terms) => i === terms.length - 1,
      fuzzy: (term) => (term.length > 3 ? 0.2 : false),
      boost: { text: 2, near: 0.5 },
      combineWith: 'AND',
      bm25: { k: 1.2, b: 0, d: 0.5 },
    },
  })
  ms.addAll(places.map((p, id) => ({ ...p, id, text: searchText(p) })))
  return {
    /** `around` is where the rider is (or will be): nearer places rank higher. */
    search(q: string, limit = 8, around?: [number, number]): Place[] {
      if (!q.trim()) return []
      const hits = ms.search(q, {
        boostDocument: (_id, _term, stored) => {
          const boost = KIND_BOOST[String(stored?.kind)] ?? 1
          if (!around || !stored) return boost
          const km = haversineM(around[0], around[1], Number(stored.lon), Number(stored.lat)) / 1000
          return boost / (1 + km / HALF_AT_KM)
        },
      })
      return hits.slice(0, limit).map((h) => ({ name: h.name, kind: h.kind, lon: h.lon, lat: h.lat, ...(h.near ? { near: h.near } : {}) }))
    },
  }
}
export type PlaceSearch = ReturnType<typeof buildSearch>
