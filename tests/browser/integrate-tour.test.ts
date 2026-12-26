import { readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { openBrowser } from '../../scripts/integrate/browser.js'
import type { Take } from '../../scripts/integrate/play.js'
import { playDesign } from '../../scripts/integrate/play-design.js'
import type { Toured } from '../../scripts/integrate/tour/tour.js'
import { VOICES } from '../support/made/voices'
import { temporaryFolders } from '../support/temporary'

const folder = fileURLToPath(new URL('../support/unnamed-design', import.meta.url))
const DESIGN = { id: 'grey', name: 'Only for trying', folder }
const newFolder = temporaryFolders()
let browser: Awaited<ReturnType<typeof openBrowser>>
let voice = ''

beforeAll(async () => {
  voice = join(await newFolder(), 'voice.wav')
  await writeFile(voice, VOICES['audio/wav']?.() ?? '')
  browser = await openBrowser(voice)
}, 60_000)
afterAll(() => browser.close())

it('shows a design without step names page by page, tries the ways in, and says what isn’t there', async () => {
  const errors: string[] = []
  const takes: Take[] = []
  const work = await newFolder()
  const { flows, tour } = await playDesign(DESIGN, {
    ...{ browser, voice, work, pace: 0 },
    note: (text) => Promise.resolve(void errors.push(text)),
    onTour: (take) => Promise.resolve(void takes.push(take)),
  })
  const said = errors.join('\n')
  const part = (id: string): Toured['steps'] => tour.find((one) => one.id === id)?.steps ?? []
  const seen = (id: string) => part(id).flatMap(({ name, trouble }) => (name.startsWith('/') ? [[name, trouble]] : []))

  expect(
    flows.every(({ stoppedAt }) => stoppedAt === 1),
    said,
  ).toBe(true)
  // Whoever is new can sign up, and then the button that begins a circle does nothing.
  expect(seen('tournew'), said).toEqual([
    ['/', undefined],
    ['/', undefined],
  ])
  expect(part('tournew').at(-1)).toMatchObject({ trouble: 'Nothing happens after that' })
  expect(part('tournew').some(({ says }) => says === 'A tap on “Create account”')).toBe(true)
  // Ravi has joined.
  expect(part('tourinvited').at(-1), said).toMatchObject({ name: '/', says: 'Your family (/)' })
  expect(seen('tournobody')).toEqual([
    ['/', undefined],
    ['/sign-up', undefined],
    ['/', undefined],
  ])
  // Nobody has drawn how to sign in.
  expect(part('tournobody').at(-1)).toMatchObject({ trouble: 'We couldn’t find a way on' })
  expect(seen('tourmember')).toEqual([
    ['/', undefined],
    ['/begin', undefined],
    ['/cocoon', 'There isn’t more on it yet'],
    ['/broken', 'Something in this page breaks'],
  ])
  expect(takes.map(({ id }) => id)).toEqual(tour.map(({ id }) => id))
  expect((await readdir(work)).some((name) => name.startsWith('tourmember-frame-'))).toBe(true)
}, 180_000)
