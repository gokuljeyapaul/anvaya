/// <reference types="vite/client" />
import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { whereTo } from '../../scripts/where-to'
import { specChecks } from '../support/spec'
import { atAnAddress, expectPretending } from './support/at-an-address'
import { covered } from './support/covered'
import { theRamans } from './support/doings'
import { inMemory } from './support/in-memory'
import { collected, journeyIn, setOutFrom } from './support/journey'
import { NEVER_REFUSED, NEVER_USED } from './support/left-out'
import { goesHome } from './support/person'

// What was typed after `npm run test:journeys --`, checked here once more: nothing else may lead to a live server.
const where = whereTo(JSON.parse(process.env.JOURNEYS ?? '[]') as string[])
const server = where.at === null ? null : atAnAddress(where)
if (server) await expectPretending(server, where)

// Only the live test says this: what the one before had no time for, or nothing.
const first = process.env.JOURNEYS_FIRST

setOutFrom({
  opens: server ? () => Promise.resolve(server) : inMemory,
  staysAfterwards: server !== null,
  keepsIn: process.env.JOURNEYS_KEEP,
  tells: where.tell,
  collects: first !== undefined,
})

// All in one file, because the last part looks at what all of them did.
const files = Object.entries(import.meta.glob('./*.journey.ts')) as [string, () => Promise<void>][]
if (first === undefined) {
  for (const [file, load] of files) {
    describe(file.replace(/^\.\/\d+-|\.journey\.ts$/g, '').replaceAll('-', ' '), load)
  }
} else {
  // Side by side, whatever comes first in each part begins before the rest, so here there are no parts.
  for (const [, load] of files) await load()
  for (const { run } of collected(first.split('\n'))) run()
}

if (server === null) {
  describe('all the journeys together', () => {
    const missing = (seen: string[], allowed: object) => seen.filter((name) => !(name in allowed))
    const needless = (seen: string[], allowed: object) => Object.keys(allowed).filter((name) => !seen.includes(name))
    const HOW = 'Add it to a journey, or to tests/journeys/support/left-out.ts with the reason'

    it('use every request of the contract', () => {
      expect(missing(covered().neverUsed, NEVER_USED), `never used by a journey. ${HOW}`).toEqual([])
      expect(needless(covered().neverUsed, NEVER_USED), 'left out, though a journey uses it').toEqual([])
    })

    it('see every request refused to somebody who may not', () => {
      expect(missing(covered().neverRefused, NEVER_REFUSED), `never refused in a journey. ${HOW}`).toEqual([])
      expect(needless(covered().neverRefused, NEVER_REFUSED), 'left out, though a journey is refused it').toEqual([])
    })

    it('and the other tests name every rule in SPEC.md, and no rule that isn’t there', async () => {
      const read = (path: string) => readFile(new URL(path, import.meta.url), 'utf8')
      const spec = specChecks(await read('../../SPEC.md'))
      const files = await readdir(new URL('../behaviour/', import.meta.url))
      const tests = (await Promise.all(files.map((name) => read(`../behaviour/${name}`)))).join('\n')
      const tested = [...tests.matchAll(/\bit(?:\.each\([\s\S]*?\))?\(\s*['"`](\d+\.\d+) /g)].map(
        ([, rule = '']) => rule,
      )
      const { rules } = covered()

      expect(spec.length).toBeGreaterThan(0)
      expect(spec.filter((rule) => !rules.has(rule) && !tested.includes(rule))).toEqual([])
      expect([...rules].filter((rule) => !spec.includes(rule))).toEqual([])
    })

    it('would notice when somebody sees too much, and leave nothing behind on a server', async () => {
      const journey = journeyIn(await inMemory())
      const { arjun, meera, circle } = await theRamans(journey)
      const { id } = await arjun.does('createPost', {
        text: 'Hello',
        mediaIds: [],
        happened: null,
        circleIds: [circle.id],
      })
      await expect(journey.onlyTheseSee({ kind: 'post', id }, [arjun, meera])).rejects.toThrow(/who sees this post/)

      await goesHome(journey, journey.everybody)
      for (const { of, login } of journey.everybody) {
        if (login) await journey.phone(of).cannot('signIn', login, 'wrong_credentials')
      }
    })
  })
}
