import { expect, it } from 'vitest'
import { catalogueOf } from '../support/catalogue'
import { migrate } from '../support/migrate'

/**
 * How the migrations since 0042 reach main, which isn't by number. A database that is there runs them like this, and a
 * new one by number. Every new one gets its place here, also before the branch that brings it is there.
 */
const REACH_MAIN =
  `0080 0081 0100 0101 0050 0070 0060 0110 0111 0112 0130 0140 0150 0160 0180 0200 0210 0190 0220 0120 0090 0240`.split(
    ' ',
  )
const LAST_IN_ORDER = '0042'
const numberOf = (file: string) => file.slice(0, 4)

const asTheyCame = (files: string[]) => {
  const later = files.filter((file) => numberOf(file) > LAST_IN_ORDER)
  expect(later.map(numberOf).filter((number) => !REACH_MAIN.includes(number))).toEqual([])
  const place = (file: string) => REACH_MAIN.indexOf(numberOf(file))
  return [...files.filter((file) => !later.includes(file)), ...later.toSorted((a, b) => place(a) - place(b))]
}

it('a new database and one that was there all along end up the same', async () => {
  const [fresh, grown] = [await migrate(), await migrate(undefined, asTheyCame)]
  const known = await catalogueOf(fresh)
  expect(known.length).toBeGreaterThan(500)
  expect(await catalogueOf(grown)).toEqual(known)
  await Promise.all([fresh.close(), grown.close()])
}, 120_000)
