import { readdir, readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import grey from '../../web-grey/vite.config'
import lamp from '../../web-lamp/vite.config'
import web from '../../web/vite.config'

/** The oldest we work on, as docs/FRONTEND.md says. */
const OLDEST = ['safari15.4', 'chrome108']
const PLACES = ['web/src', 'web-grey/src', 'web-lamp/src', 'shared/src']

/** Not there yet. Building changes how things are written for older phones, but adds nothing that they lack. */
const TOO_NEW = [
  /\.(?:toSorted|toReversed|toSpliced|isWellFormed|toWellFormed)\(/,
  /\.(?:intersection|difference|symmetricDifference|isSubsetOf|isSupersetOf|isDisjointFrom)\(/,
  /\b(?:Object|Map)\.groupBy\b/,
  /\bArray\.fromAsync\b/,
  /\bPromise\.(?:withResolvers|try)\b/,
  /\bAbortSignal\.(?:any|timeout)\b/,
  /\bURL\.(?:canParse|parse)\(/,
  /\bIntl\.DurationFormat\b/,
  // One that looks behind stops the whole app there.
  /\(\?<[=!]/,
]

async function filesIn(place: string): Promise<string[]> {
  const names = await readdir(new URL(`../../${place}/`, import.meta.url), { recursive: true })
  return names.filter((name) => /\.tsx?$/.test(name)).map((name) => `${place}/${name}`)
}

it('nothing that runs in a browser needs a newer one', async () => {
  const files = (await Promise.all(PLACES.map(filesIn))).flat()
  const texts = await Promise.all(files.map((file) => readFile(new URL(`../../${file}`, import.meta.url), 'utf8')))
  const found = files.flatMap((file, i) =>
    TOO_NEW.filter((one) => one.test(texts[i] ?? '')).map((one) => `${file}: ${one.source}`),
  )
  expect(found).toEqual([])
})

it('each design is built for them', async () => {
  for (const config of [web, grey, lamp]) expect(config).toMatchObject({ build: { target: OLDEST } })
  const said = await readFile(new URL('../../docs/FRONTEND.md', import.meta.url), 'utf8')
  expect(said).toContain('iOS 15.4')
  expect(said).toContain('Chrome 108')
})
