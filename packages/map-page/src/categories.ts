// Ported from Sakto (src/places/categories.ts): each place kind's colour group and icon, for the map's POI markers.
// What each kind of place is called, its color group and its icon: one table for the map's markers and
// labels and for search results. Kinds are OpenStreetMap's (amenity, shop, tourism… values).
type Lang = 'en' | 'fil'
import type { Mode as Theme } from '@todago/config'
import type { IconKey } from './icons.ts'

export type Group = 'food' | 'shop' | 'health' | 'money' | 'learn' | 'civic' | 'area'

export interface Category {
  group: Group
  icon: IconKey
  en: string
  fil: string
  /** Drawn on the map. Areas have their own map labels, and some kinds are only worth finding by search. */
  map: boolean
  /** Which label wins when two collide on the map: lower first. Landmarks people give as directions win. */
  rank: number
}

type Names = Record<string, [en: string, fil?: string]>
const kinds = (group: Group, icon: IconKey, names: Names, opts: { map?: boolean; rank?: number } = {}) =>
  Object.fromEntries(
    Object.entries(names).map(([kind, [en, fil]]) => [kind, { group, icon, en, fil: fil ?? en, map: opts.map ?? true, rank: opts.rank ?? 2 }]),
  ) as Record<string, Category>

export const CATEGORIES: Record<string, Category> = {
  ...kinds('food', 'fastfood', { fast_food: ['Fast food'], food_court: ['Food court'] }),
  ...kinds('food', 'food', { restaurant: ['Restaurant', 'Kainan'], food: ['Eatery', 'Kainan'], bbq: ['Barbecue', 'Ihawan'] }),
  ...kinds('food', 'cafe', { cafe: ['Café', 'Kapihan'], ice_cream: ['Ice cream'] }),
  ...kinds('food', 'bar', { bar: ['Bar'], pub: ['Bar'] }),
  ...kinds('food', 'bakery', { bakery: ['Bakery', 'Panaderya'], pastry: ['Pastry shop', 'Pastry'] }),

  ...kinds('shop', 'cart', { marketplace: ['Market', 'Palengke'] }, { rank: 0 }),
  ...kinds('shop', 'cart', { supermarket: ['Supermarket'] }, { rank: 1 }),
  ...kinds('shop', 'cart', { greengrocer: ['Fruits and vegetables', 'Gulayan'] }),
  ...kinds('shop', 'store', { convenience: ['Convenience store'], variety_store: ['Variety store'] }),
  ...kinds('shop', 'bag', { mall: ['Mall'] }, { rank: 0 }),
  ...kinds('shop', 'bag', { department_store: ['Department store'] }, { rank: 1 }),
  ...kinds('shop', 'bag', {
    retail: ['Shop', 'Tindahan'],
    clothes: ['Clothing', 'Damit'],
    shoes: ['Shoes', 'Sapatos'],
    electronics: ['Electronics'],
    appliance: ['Appliances'],
    computer: ['Computers'],
    mobile_phone: ['Phones', 'Cellphone'],
    books: ['Bookstore'],
    furniture: ['Furniture'],
    hardware: ['Hardware'],
    doityourself: ['Hardware'],
  }),

  ...kinds('health', 'hospital', { hospital: ['Hospital', 'Ospital'] }, { rank: 0 }),
  ...kinds('health', 'clinic', { clinic: ['Clinic', 'Klinika'], doctors: ['Clinic', 'Klinika'], dentist: ['Dentist', 'Dentista'], health_post: ['Health center'] }),
  ...kinds('health', 'pharmacy', { pharmacy: ['Pharmacy', 'Botika'], chemist: ['Drugstore', 'Botika'] }),

  ...kinds('money', 'peso', {
    bank: ['Bank', 'Bangko'],
    atm: ['ATM'],
    pawnbroker: ['Pawnshop', 'Sanglaan'],
    money_lender: ['Lending', 'Pautang'],
    payment_centre: ['Payment center', 'Bayaran'],
    bureau_de_change: ['Money changer'],
  }),

  ...kinds('learn', 'school', { college: ['College', 'Kolehiyo'], university: ['University', 'Unibersidad'] }, { rank: 0 }),
  ...kinds('learn', 'school', { school: ['School', 'Paaralan'] }, { rank: 1 }),
  ...kinds('learn', 'school', { kindergarten: ['Kindergarten'] }),
  ...kinds('learn', 'book', { library: ['Library', 'Aklatan'] }),

  ...kinds('civic', 'worship', { place_of_worship: ['Place of worship', 'Sambahan'], church: ['Church', 'Simbahan'], chapel: ['Chapel', 'Kapilya'] }, { rank: 1 }),
  ...kinds('civic', 'civic', { townhall: ['Hall', 'Bulwagan'] }, { rank: 1 }),
  ...kinds('civic', 'civic', { courthouse: ['Court', 'Korte'], community_centre: ['Community center'], government: ['Government office', 'Tanggapan ng gobyerno'] }),
  ...kinds('civic', 'police', { police: ['Police', 'Pulis'] }),
  ...kinds('civic', 'fire', { fire_station: ['Fire station', 'Bumbero'] }),
  ...kinds('civic', 'mail', { post_office: ['Post office'] }),
  ...kinds('civic', 'bus', { bus_station: ['Bus terminal', 'Terminal ng bus'], transportation: ['Terminal'] }, { rank: 0 }),
  ...kinds('civic', 'boat', { ferry_terminal: ['Port', 'Pantalan'] }, { rank: 0 }),
  ...kinds('civic', 'fuel', { fuel: ['Gas station', 'Gasolinahan'] }, { rank: 1 }),
  ...kinds('civic', 'bed', { hotel: ['Hotel'], motel: ['Motel'], resort: ['Resort'], beach_resort: ['Beach resort'], guest_house: ['Guest house'], hostel: ['Hostel'] }),
  ...kinds('civic', 'star', { museum: ['Museum'], attraction: ['Sight', 'Pasyalan'], sports_centre: ['Sports center'], sports_hall: ['Gym'], events_venue: ['Events venue', 'Pagdarausan'] }),

  // Search only: areas (the map labels them itself) and everyday services.
  ...kinds('area', 'pin', { barangay: ['Barangay'], city: ['City', 'Lungsod'], town: ['Town', 'Bayan'], island: ['Island', 'Isla'] }, { map: false }),
  ...kinds(
    'area',
    'pin',
    { suburb: ['Area', 'Lugar'], quarter: ['Area', 'Lugar'], neighbourhood: ['Area', 'Lugar'], village: ['Village', 'Nayon'], hamlet: ['Area', 'Lugar'], locality: ['Area', 'Lugar'], city_block: ['Area', 'Lugar'] },
    { map: false },
  ),
  ...kinds('civic', 'star', { park: ['Park', 'Parke'] }, { map: false }),
  ...kinds(
    'civic',
    'dot',
    {
      laundry: ['Laundry', 'Labahan'],
      hairdresser: ['Salon'],
      beauty: ['Salon'],
      car_repair: ['Auto repair', 'Talyer'],
      motorcycle: ['Motorcycle shop'],
      car: ['Car dealer'],
      company: ['Company', 'Kompanya'],
      office: ['Office', 'Opisina'],
      building: ['Building', 'Gusali'],
      commercial: ['Commercial building', 'Gusaling pangkomersyo'],
      apartments: ['Apartments'],
      house: ['House', 'Bahay'],
      residential: ['Homes', 'Kabahayan'],
    },
    { map: false },
  ),
}

/** Kinds drawn on the map, in a stable order. */
export const MAP_KINDS = Object.keys(CATEGORIES).filter((k) => CATEGORIES[k].map)

const readable = (kind: string) => {
  const s = kind.replace(/[_;]+/g, ' ').trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function categoryOf(kind: string): Category {
  return CATEGORIES[kind] ?? { group: 'civic', icon: 'dot', en: readable(kind), fil: readable(kind), map: false, rank: 3 }
}

export const categoryLabel = (kind: string, lang: Lang) => categoryOf(kind)[lang]

/**
 * Per theme: the marker circle, the icon drawn in it, and the label beside it. Chosen to read on every ground the map
 * paints (MAP_GROUNDS in src/map/style.ts: open land, built-up areas, school grounds, woods, building roofs), labels
 * 4.5:1 and circles 3:1, and kept off the pickup blue and destination red, so a shop never looks like a pin.
 */
export const GROUP_COLORS: Record<Theme, Record<Group, { fill: string; glyph: string; text: string }>> = {
  light: {
    food: { fill: '#c2500f', glyph: '#ffffff', text: '#8c3a07' },
    shop: { fill: '#0b7c84', glyph: '#ffffff', text: '#075a61' },
    health: { fill: '#c2337a', glyph: '#ffffff', text: '#922257' },
    money: { fill: '#1d8456', glyph: '#ffffff', text: '#115d3c' },
    learn: { fill: '#6c47c2', glyph: '#ffffff', text: '#5b38ad' },
    civic: { fill: '#5a6478', glyph: '#ffffff', text: '#4a5368' },
    area: { fill: '#5a6478', glyph: '#ffffff', text: '#4a5368' },
  },
  dark: {
    food: { fill: '#e0692a', glyph: '#ffffff', text: '#ff9a66' },
    shop: { fill: '#15959e', glyph: '#ffffff', text: '#5fd3d9' },
    health: { fill: '#d3458a', glyph: '#ffffff', text: '#ff86bd' },
    money: { fill: '#22a06a', glyph: '#ffffff', text: '#62dca0' },
    learn: { fill: '#8a6ae0', glyph: '#ffffff', text: '#b9a2ff' },
    civic: { fill: '#6b7894', glyph: '#ffffff', text: '#b0bad3' },
    area: { fill: '#6b7894', glyph: '#ffffff', text: '#b0bad3' },
  },
}

/** The ring around each marker, separating it from roads and buildings beneath. */
export const MARKER_RING: Record<Theme, string> = { light: '#ffffff', dark: '#0a1022' }
