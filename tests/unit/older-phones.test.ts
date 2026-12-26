import { readdir, readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'

/** Not in Safari before iOS 16, nor in Chrome before 110. Building adds nothing for them, so a page would break there. */
const TOO_NEW = /\.(?:toSorted|toReversed|toSpliced)\(/
const PLACES = ['web/src', 'web-grey/src', 'shared/src']

async function filesIn(place: string): Promise<string[]> {
  const root = new URL(`../../${place}/`, import.meta.url)
  const names = await readdir(root, { recursive: true }).catch(() => [])
  return names.filter((name) => /\.tsx?$/.test(name)).map((name) => `${place}/${name}`)
}

it('what runs in a browser also runs on phones that are some years old', async () => {
  const files = (await Promise.all(PLACES.map(filesIn))).flat()
  expect(files.length).toBeGreaterThan(50)
  const texts = await Promise.all(files.map((file) => readFile(new URL(`../../${file}`, import.meta.url), 'utf8')))
  expect(files.filter((_file, i) => TOO_NEW.test(texts[i] ?? ''))).toEqual([])
})
