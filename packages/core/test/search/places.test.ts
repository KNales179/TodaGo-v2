import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { haversineM } from '../../src/geo/distance.ts'
import { buildSearch, normalize } from '../../src/search/places.ts'

const FILE = '../../packs/lucena/places.json'

describe('normalize', () => {
  it('reads Brgy./Bgy. as Barangay and drops accents', () => {
    expect(normalize('Brgy.')).toBe('barangay')
    expect(normalize('bgy')).toBe('barangay')
    expect(normalize('Peñafrancia')).toBe('penafrancia')
  })
})

describe.skipIf(!existsSync(FILE))('search over Lucena places', () => {
  const s = buildSearch(JSON.parse(readFileSync(FILE, 'utf8')))
  it('finds SM City Lucena itself first, not its parking', () => expect(s.search('sm city')[0].name).toBe('SM City Lucena'))
  it('finds a barangay from "brgy 10"', () => expect(s.search('brgy 10')[0].name).toBe('Barangay 10'))
  it('forgives a typo', () => expect(s.search('pacfic mal')[0].name).toBe('Pacific Mall'))
  it('finds by prefix while typing', () => expect(s.search('perez pa')[0].name).toBe('Perez Park'))
  it('returns nothing for an empty query', () => expect(s.search('  ')).toEqual([]))
  it('still finds SM City Lucena itself first from across town', () => expect(s.search('sm city', 8, [121.58, 13.95])[0].name).toBe('SM City Lucena'))
  it('lists gas stations nearest first, however each is named', () => {
    const perezPark = s.search('perez park')[0]
    const from: [number, number] = [perezPark.lon, perezPark.lat]
    const km = s.search('gas station', 8, from).map((p) => Math.round(haversineM(from[0], from[1], p.lon, p.lat) / 10) / 100)
    expect(km).toEqual([...km].sort((a, b) => a - b))
  })
  it('does not read a short word as a typo of another ("atm" is not "at")', () => {
    for (const p of s.search('atm', 20)) expect(p.kind).toBe('atm')
  })
  it('finds the market from "palengke"', () => expect(s.search('palengke')[0].kind).toBe('marketplace'))
  it('finds a drugstore from "botika"', () => expect(['pharmacy', 'chemist']).toContain(s.search('botika')[0].kind))
  it('lists a chain nearest first, whatever each branch calls itself', () => {
    // From Perez Park, "Jollibee Agora" (610 m) is nearer than most plain "Jollibee"s and must not sink below them.
    const perezPark = s.search('perez park')[0]
    const from: [number, number] = [perezPark.lon, perezPark.lat]
    const km = s.search('jollibee', 8, from).map((p) => Math.round(haversineM(from[0], from[1], p.lon, p.lat) / 10) / 100)
    expect(km).toEqual([...km].sort((a, b) => a - b))
  })
})

describe('finding places by what they are', () => {
  const s = buildSearch([
    { name: 'Mercury Drug', kind: 'pharmacy', lon: 121.61, lat: 13.93, near: 'Quezon Avenue' },
    { name: 'Lucena City Public Market', kind: 'marketplace', lon: 121.615, lat: 13.935 },
  ])
  it('in English', () => expect(s.search('pharmacy')[0].name).toBe('Mercury Drug'))
  it('in Filipino', () => expect(s.search('palengke')[0].name).toBe('Lucena City Public Market'))
  it('the name still finds it', () => expect(s.search('mercury')[0].name).toBe('Mercury Drug'))
})

describe('other names', () => {
  const s = buildSearch([
    { name: 'Lucena East Ⅰ Elementary School', alt: ['Lucena East 1 Elementary School'], kind: 'school', lon: 121.62, lat: 13.94 },
    { name: 'Magill Memorial School', kind: 'school', lon: 121.611, lat: 13.931 },
  ])
  it('find a place by a word only its other name has', () => expect(s.search('lucena east 1')[0].name).toBe('Lucena East Ⅰ Elementary School'))
  it('do not count a word twice, so a nearer school still comes first', () => expect(s.search('school', 8, [121.61, 13.93])[0].name).toBe('Magill Memorial School'))
})

describe('telling same-named places apart', () => {
  const s = buildSearch([
    { name: 'Jollibee', kind: 'fast_food', lon: 121.6132, lat: 13.936, near: 'Quezon Avenue' },
    { name: 'Jollibee', kind: 'fast_food', lon: 121.6244, lat: 13.9411, near: 'SM City Lucena' },
    { name: 'Jollibee', kind: 'fast_food', lon: 121.6179, lat: 13.9584, near: 'Lucena Grand Central Terminal' },
    { name: 'Quezon Avenue Bakeshop', kind: 'bakery', lon: 121.61, lat: 13.93 },
  ])
  it('says where each one is', () =>
    expect(s.search('jollibee').map((p) => p.near).sort()).toEqual(['Lucena Grand Central Terminal', 'Quezon Avenue', 'SM City Lucena']))
  it('finds a branch by where it is', () => expect(s.search('jollibee sm')[0].near).toBe('SM City Lucena'))
  it('finds a branch by its street, abbreviated', () => expect(s.search('jollibee quezon ave')[0].near).toBe('Quezon Avenue'))
  it('puts the branch nearest you first', () => {
    expect(s.search('jollibee', 8, [121.6245, 13.941])[0].near).toBe('SM City Lucena')
    expect(s.search('jollibee', 8, [121.618, 13.958])[0].near).toBe('Lucena Grand Central Terminal')
    expect(s.search('jollibee', 8, [121.613, 13.9361])[0].near).toBe('Quezon Avenue')
  })
  it('a name match beats a place that is only near that name', () => expect(s.search('quezon avenue')[0].name).toBe('Quezon Avenue Bakeshop'))
})
