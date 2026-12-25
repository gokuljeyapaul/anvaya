import type { City } from '@anvaya/shared'
import countries from './cities.json'

export interface Place {
  /** The same for two spellings of one city. */
  city: string
  latitude: number
  longitude: number
  timeZone: string
}

interface Country {
  middle: Place
  cities: Map<string, Place>
}

const LINES = new Map<string, string>(Object.entries(countries))
/** Only the countries somebody asked for are ever read, and each of them once. */
const known = new Map<string, Country>()

/** Null for a country that doesn't exist. A city nobody knows is taken to be in the middle of its country. */
export function placeOf({ name, country }: City): Place | null {
  const { middle, cities } = countryOf(country) ?? {}
  if (!middle || !cities) return null
  // Some people write "Madurai, Tamil Nadu".
  const [short = name] = name.split(',')
  return cities.get(plain(name)) ?? cities.get(plain(short)) ?? { ...middle, city: `${country} ${plain(name)}` }
}

const EARTH_RADIUS_KM = 6371

/** In a straight line over the ground. */
export function kmBetween(from: Place, to: Place): number {
  const [here, there] = [radians(from.latitude), radians(to.latitude)]
  const half =
    Math.sin((there - here) / 2) ** 2 +
    Math.cos(here) * Math.cos(there) * Math.sin(radians(to.longitude - from.longitude) / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(half)))
}

const radians = (degrees: number) => (degrees * Math.PI) / 180

function countryOf(code: string): Country | null {
  const line = LINES.get(code)
  if (line === undefined) return null
  const country = known.get(code) ?? readCountry(code, line)
  known.set(code, country)
  return country
}

/** The format is described in README.md. */
function readCountry(code: string, line: string): Country {
  const [whole = '', ...parts] = line.split('|')
  const [timeZone = '', latitude, longitude] = whole.split(';')
  const cities = new Map<string, Place>()
  const places = parts.map((part, index) => {
    const [names = '', north, east, itsOwn = timeZone] = part.split(';')
    const place = { city: `${code}/${String(index)}`, ...at(north, east), timeZone: itsOwn }
    return { names: names.split(','), place }
  })
  // What a city is called comes before what another one was also called, and a big city before a small one.
  for (const { names, place } of places) keepFirst(cities, names.slice(0, 1), place)
  for (const { names, place } of places) keepFirst(cities, names, place)
  return { middle: { city: code, ...at(latitude, longitude), timeZone }, cities }
}

function keepFirst(cities: Map<string, Place>, names: string[], place: Place): void {
  for (const name of names) if (!cities.has(name)) cities.set(name, place)
}

const at = (latitude = '', longitude = '') => ({ latitude: Number(latitude), longitude: Number(longitude) })

/** Without accents, capitals or punctuation. Must stay the same as in scripts/make-cities.js. */
function plain(name: string): string {
  const letters = name.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase()
  return (letters.match(/[\p{L}\p{N}]+/gu) ?? []).join(' ')
}
