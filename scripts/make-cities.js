// Makes api/src/core/cities/cities.json out of two npm packages that carry GeoNames data. Only their data is read:
// nothing in them is run. How to use it is in api/src/core/cities/README.md.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [placesFolder, namesFolder] = process.argv.slice(2)
if (!placesFolder || !namesFolder) throw new Error('Say where the two packages are. See api/src/core/cities/README.md.')

const OUT = new URL('../api/src/core/cities/cities.json', import.meta.url)
const BIG = 100_000
/** Where most families who use Anvaya have somebody, so smaller towns and every other spelling matter. */
const NEAR = new Set(['IN', 'LK', 'BD', 'NP', 'PK', 'BT', 'MV', 'MM', 'SG', 'MY', 'AE'])
const BIG_ENOUGH_NEAR = 50_000
/** So that every country has some, however small it is. */
const AT_LEAST = 3
const LANGUAGES = ['de', 'es', 'fr', 'ca', 'it', 'pt', 'nl']

/** Must stay the same as in api/src/core/cities/index.ts. */
const plain = (name) =>
  (
    name
      .normalize('NFD')
      .replaceAll(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).join(' ')

/** Each file is one line of code around a text of JSON. */
async function dataIn(file) {
  const code = await readFile(join(namesFolder, 'dist/data', file), 'utf8')
  const text = /JSON\.parse\('(.*)'\);/su.exec(code)?.[1]
  if (text === undefined) throw new Error(`${file} doesn't look as expected.`)
  return JSON.parse(text.replaceAll(/\\(['\\])/gu, '$1'))
}

async function readPlaces() {
  const [first, ...lines] = (await readFile(join(placesFolder, 'places.tsv'), 'utf8')).trimEnd().split('\n')
  const { timezones, regions } = JSON.parse(first)
  return lines.map((line) => {
    const [name, ascii, region, latitude, longitude, zone, isDistrict, others = ''] = line.split('\t')
    return {
      name,
      country: regions[Number(region)][0],
      at: [Number(latitude), Number(longitude)],
      zone: timezones[Number(zone)],
      isDistrict: isDistrict === '1',
      names: [name, ascii],
      others: others.split('|'),
    }
  })
}

const nearby = ([a, b], [c, d]) => Math.abs(a - c) < 0.02 && Math.abs(b - d) < 0.02

/** How many live there, and what other languages call it. */
async function createKnown() {
  const { cities } = await dataIn('cities-10000.js')
  const translated = await Promise.all(LANGUAGES.map(async (one) => (await dataIn(`locales/${one}.js`)).cities))
  const byName = Map.groupBy(cities, ([, name, , , country]) => `${country} ${name}`)
  return ({ country, name, at }) => {
    const found = byName.get(`${country} ${name}`)?.find((city) => nearby(at, [city[2], city[3]]))
    if (!found) return { people: 0, names: [] }
    return { people: found[6], names: translated.map((names) => names[found[0]]).filter(Boolean) }
  }
}

/** On a globe, so that a country over the date line has its middle in the right half of the world. */
function middleOf(places) {
  let [x, y, z] = [0, 0, 0]
  for (const { at } of places) {
    const [latitude, longitude] = at.map((degrees) => (degrees * Math.PI) / 180)
    x += Math.cos(latitude) * Math.cos(longitude)
    y += Math.cos(latitude) * Math.sin(longitude)
    z += Math.sin(latitude)
  }
  return [Math.atan2(z, Math.hypot(x, y)), Math.atan2(y, x)].map((angle) => (angle * 180) / Math.PI)
}

const short = (degrees) => String(Number(degrees.toFixed(2)))

function asLine({ country, names, others, at, zone }, theirs, usualZone) {
  const spelled = [...names, ...theirs, ...(NEAR.has(country) ? others : [])].map(plain).filter(Boolean)
  const parts = [[...new Set(spelled)].join(','), ...at.map(short)]
  return [...parts, ...(zone === usualZone ? [] : [zone])].join(';')
}

const known = await createKnown()
const countries = {}
const byCountry = Map.groupBy(await readPlaces(), ({ country }) => country)
for (const country of [...byCountry.keys()].toSorted()) {
  // The biggest comes first, and its time zone is the one most people there live by.
  const places = byCountry.get(country)
  const [{ zone }] = places
  const enough = NEAR.has(country) ? BIG_ENOUGH_NEAR : BIG
  const lines = []
  for (const place of places.filter(({ isDistrict }) => !isDistrict)) {
    const { people, names } = known(place)
    if (people >= enough || lines.length < AT_LEAST) lines.push(asLine(place, names, zone))
  }
  countries[country] = [[zone, ...middleOf(places).map(short)].join(';'), ...lines].join('|')
}
await writeFile(OUT, `${JSON.stringify(countries, null, 2)}\n`)
