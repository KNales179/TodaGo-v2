// Invented people for the demo (spec §16). Phones are +63917000xxxx, plates DMO 1xx.
export interface Person {
  name: string
  phone: string
  plate?: string
  trikeColor?: 'yellow' | 'green'
}

const DRIVER_NAMES = [
  'Rico Mendoza', 'Tonyo Bautista', 'Jun Villanueva', 'Edwin Ramos', 'Arnel Castillo', 'Boyet Navarro',
  'Danilo Aquino', 'Rommel Flores', 'Nestor Garcia', 'Lito Mercado', 'Rey Dimaculangan', 'Jomar Salazar',
  'Pido Manalo', 'Carding Robles', 'Elmer Tolentino', 'Ramil Santos', 'Oscar de Leon', 'Gerry Pascual',
]
const PASSENGER_NAMES = [
  'Bea Santos', 'Liza Marquez', 'Joy Fernandez', 'Mark Reyes', 'Carla Domingo', 'Paolo Cruz', 'Aling Nena Torres',
  'Mang Berto Lim', 'Kim Ocampo', 'Rose Valdez', 'Jessa Morales', 'Ivan Herrera', 'Trina Javier', 'Noel Dizon',
  'Grace Soriano', 'Ana Lopez',
]

const phone = (n: number) => `+63917000${String(n).padStart(4, '0')}`

export const PEOPLE: { drivers: Person[]; passengers: Person[] } = {
  drivers: DRIVER_NAMES.map((name, i) => ({ name, phone: phone(1000 + i), plate: `DMO ${101 + i}`, trikeColor: i % 3 === 2 ? 'green' : 'yellow' })),
  passengers: PASSENGER_NAMES.map((name, i) => ({ name, phone: phone(2000 + i) })),
}
