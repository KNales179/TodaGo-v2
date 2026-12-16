// Ported from Sakto (src/places/glyphs.ts): the place icons the map paints inside its POI markers.
// Sakto's place icons: filled shapes drawn on a 24-unit grid, made to sit white inside a small colored circle
// on the map (about 12 px across) and in search results. One family: no hairlines (strokes ≥ 1.5 units),
// rounded where a real object is rounded, and nothing borrowed from a brand. The map draws them with
// Path2D; search results draw them as SVG.

export interface GlyphPart {
  d: string
  /** Cut the inner shapes out (windows, holes) instead of filling them. */
  evenodd?: boolean
}

const g = (...parts: (string | GlyphPart)[]): GlyphPart[] => parts.map((p) => (typeof p === 'string' ? { d: p } : p))

export const GLYPHS = {
  // Burger: fast food, food courts.
  fastfood: g(
    'M4.75 10.75a7.25 6.5 0 0 1 14.5 0z',
    'M3.5 13.5a1.25 1.25 0 0 1 1.25-1.25h14.5a1.25 1.25 0 0 1 0 2.5H4.75a1.25 1.25 0 0 1-1.25-1.25z',
    'M5 16.25h14v.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z',
  ),
  // Fork and knife: restaurants, eateries.
  food: g(
    'M4.75 3.5h1.5V8h1V3.5h1.5V8h1V3.5h1.5v5.2a3 3 0 0 1-2.25 2.9v8.9h-2v-8.9A3 3 0 0 1 4.75 8.7z',
    'M15 3.5c2.2.6 3.75 3 3.75 6.5v2.5h-1.75V20a1 1 0 0 1-2 0z',
  ),
  // Cup and saucer: cafés.
  cafe: g(
    'M5 7.5h11.5V12a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z',
    'M16.5 8.75h1a3 3 0 0 1 0 6h-1.25v-2h1.25a1 1 0 0 0 0-2h-1z',
    'M4.25 18.75h15a1.1 1.1 0 0 1 0 2.2h-15a1.1 1.1 0 0 1 0-2.2z',
  ),
  // Cocktail glass: bars.
  bar: g('M4 4.5h16l-6.75 7.4v6.6h3.25v2h-9v-2h3.25v-6.6z'),
  // Bread roll (pandesal): bakeries.
  bakery: g({
    d: 'M3.5 14c0-4.4 3.8-7.5 8.5-7.5s8.5 3.1 8.5 7.5c0 2.1-1.3 3.5-3 3.5h-11c-1.7 0-3-1.4-3-3.5z M8.4 9.4l1.6.9-1.9 3.3-1.6-.9z M12.8 8.9l1.6.9-1.9 3.3-1.6-.9z',
    evenodd: true,
  }),
  // Shopping cart: supermarkets, markets.
  cart: g(
    'M2.5 2.5h4l3.9 13.5H20v2H8.9L5 4.5H2.5z',
    'M7.2 6h13.8l-1.9 7.5H9.4z',
    'M9.5 20.6a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0z',
    'M16.5 20.6a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0z',
  ),
  // Storefront with an awning: convenience stores, sari-sari.
  store: g('M4.5 3.5h15L21 9a2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0 2.25 2.25 0 0 1-4.5 0A2.25 2.25 0 0 1 3 9z', {
    d: 'M4.5 13h15v7.5h-15z M10.25 15.25h3.5v5.25h-3.5z',
    evenodd: true,
  }),
  // Shopping bag: malls, department stores, other shops.
  bag: g('M5 8h14l-.9 12.1a1.5 1.5 0 0 1-1.5 1.4H7.4a1.5 1.5 0 0 1-1.5-1.4z', 'M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8h-2V6.5a1.5 1.5 0 0 0-3 0V8z'),
  // Capsule: pharmacies.
  pharmacy: g('M15.32 14.33l3.05-3.04a4 4 0 0 0-5.66-5.66L9.66 8.67z', 'M14.34 15.33l-3.05 3.04a4 4 0 0 1-5.66-5.66l3.05-3.04z'),
  // H: hospitals.
  hospital: g('M6 5h3.25v5.4h5.5V5H18v14h-3.25v-5.4h-5.5V19H6z'),
  // Plus: clinics, doctors, dentists, health centers.
  clinic: g('M10 4.5h4V10h5.5v4H14v5.5h-4V14H4.5v-4H10z'),
  // Peso sign: banks, ATMs, pawnshops, lending.
  peso: g({ d: 'M6.5 4h6.25a5.25 5.25 0 0 1 0 10.5H9.75V20H6.5z M9.75 7v4.25h3a2.125 2.125 0 0 0 0-4.25z', evenodd: true }, 'M3.75 6h15.75v1.6H3.75z M3.75 9.65h15.75v1.6H3.75z'),
  // Mortarboard: schools, colleges.
  school: g('M12 3.75l10 4.75-10 4.75L2 8.5z', 'M6.25 12v3.4c0 1.8 2.6 3.25 5.75 3.25s5.75-1.45 5.75-3.25V12L12 14.75z', 'M20.25 9.5h1.5v6.5h-1.5z'),
  // Open book: libraries.
  book: g('M3 5.75c2.9-1.1 5.9-1 8.25.6V20c-2.35-1.4-5.35-1.5-8.25-.5z', 'M21 5.75c-2.9-1.1-5.9-1-8.25.6V20c2.35-1.4 5.35-1.5 8.25-.5z'),
  // Chapel with a steeple (no cross: places of worship of every faith).
  worship: g('M12 2.5l2.75 3.25V8.5l5 4.25V21H15v-4.25a3 3 0 0 0-6 0V21H4.25v-8.25l5-4.25V5.75z'),
  // Fuel pump: gas stations.
  fuel: g(
    { d: 'M4.5 5a2 2 0 0 1 2-2H13a2 2 0 0 1 2 2v14.5h.75v2H3.75v-2h.75z M7 5.5h5.5v4.25H7z', evenodd: true },
    'M15 8h3a2.25 2.25 0 0 1 2.25 2.25v6.25H18.5v-6.25a.5.5 0 0 0-.5-.5h-3z',
  ),
  // Bed: hotels, inns, resorts.
  bed: g(
    'M2.5 6.5H5v7h16.5v6H19V17H5v2.5H2.5z',
    'M6.25 10.5a1.75 1.75 0 0 1 1.75-1.75h1.5a1.75 1.75 0 0 1 1.75 1.75v1.75h-5z',
    'M12.5 8.75H18a3.5 3.5 0 0 1 3.5 3.5h-9z',
  ),
  // Bus front: bus terminals.
  bus: g(
    {
      d: 'M6.5 3h11A2.5 2.5 0 0 1 20 5.5V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5.5A2.5 2.5 0 0 1 6.5 3z M6.5 6.5v5h11v-5z M7.75 14.25a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 1 0-2.5 0z M13.75 14.25a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 1 0-2.5 0z',
      evenodd: true,
    },
    'M5.5 18h3v2.25a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1-.75-.75z',
    'M15.5 18h3v2.25a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1-.75-.75z',
  ),
  // Ferry: ports.
  boat: g('M2.5 13.5h19l-2.75 5.25a1.5 1.5 0 0 1-1.33.75H6.58a1.5 1.5 0 0 1-1.33-.75z', 'M6.5 8.5H16l2 3.5H6.5z', 'M8.5 4.5H11v3H8.5z'),
  // Columned hall: city and barangay halls, courts, community centers.
  civic: g('M12 3l9 4.25V9H3V7.25z', 'M5 10.5h2.5v7H5z M10.75 10.5h2.5v7h-2.5z M16.5 10.5H19v7h-2.5z', 'M3 18.5h18V21H3z'),
  // Shield with a star: police.
  police: g({
    d: 'M12 2.5l7.5 2.75v5.6c0 4.65-3.15 8.4-7.5 10.65-4.35-2.25-7.5-6-7.5-10.65v-5.6z M12 7.6l.85 2.43 2.57.06-2.04 1.56.74 2.46L12 12.65l-2.12 1.46.74-2.46-2.04-1.56 2.57-.06z',
    evenodd: true,
  }),
  // Flame: fire stations.
  fire: g('M12 2.5c.6 3 4.75 5.25 4.75 10.25a4.75 4.75 0 0 1-9.5 0c0-2.25 1-3.85 2.35-5.05.05 1.75.75 2.9 1.9 3.4C10.6 8.1 11.1 5.2 12 2.5z'),
  // Envelope: post offices.
  mail: g({ d: 'M3 6h18v12.5H3z M4.75 7.75L12 13l7.25-5.25V9.9L12 15.15 4.75 9.9z', evenodd: true }),
  // Star: sights, museums, venues, sports.
  star: g('M12 3.25l2.6 5.55 6.05.75-4.45 4.15 1.15 6L12 16.75 6.65 19.7l1.15-6-4.45-4.15 6.05-.75z'),
  // Map pin: barangays and other areas (search results only).
  pin: g({ d: 'M12 2.5a7 7 0 0 1 7 7c0 4.8-5 9.9-7 11.9-2-2-7-7.1-7-11.9a7 7 0 0 1 7-7z M12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5z', evenodd: true }),
  // Dot: any other kind of place.
  dot: g('M12 7.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 1 1 0-9z'),
} satisfies Record<string, GlyphPart[]>

export type IconKey = keyof typeof GLYPHS
