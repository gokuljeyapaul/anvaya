import { readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { openBrowser } from '../../scripts/integrate/browser.js'
import { FLOWS } from '../../scripts/integrate/flows.js'
import type { Take } from '../../scripts/integrate/play.js'
import { playDesign } from '../../scripts/integrate/play-design.js'
import type { Toured } from '../../scripts/integrate/tour/tour.js'
import { VOICES } from '../support/made/voices'
import { temporaryFolders } from '../support/temporary'

const designIn = (folder: string) => ({
  ...{ id: 'grey', name: 'Only for trying' },
  folder: fileURLToPath(new URL(`../support/${folder}`, import.meta.url)),
})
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
  const { flows, tour } = await playDesign(designIn('unnamed-design'), {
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

it('doesn’t blame signing up when a story has signed Meena up before, and stopped after that', async () => {
  const errors: string[] = []
  const { flows, tour } = await playDesign(designIn('half-named-design'), {
    ...{ browser, voice, work: await newFolder(), pace: 0, waits: 3000 },
    flows: FLOWS.filter(({ id }) => id === 'begin'),
    note: (text) => Promise.resolve(void errors.push(text)),
    onTour: () => Promise.resolve(),
  })
  const steps = tour.find(({ id }) => id === 'tournew')?.steps ?? []
  expect(flows[0]?.steps.at(-1)?.name, errors.join('\n')).toBe('circle.name')
  expect(steps.map(({ says }) => says)).toContain('Your family (/)')
  expect(steps.at(-1)?.says).toBe('“She starts a circle for her family” ends here')
}, 180_000)

it('takes no time from others when the time is up', async () => {
  const [begun, takes] = [Date.now(), [] as Take[]]
  const { tour, isCut } = await playDesign(designIn('unnamed-design'), {
    ...{ browser, voice, work: await newFolder(), pace: 0, until: Date.now() },
    note: () => Promise.resolve(),
    onTour: (take) => Promise.resolve(void takes.push(take)),
  })
  expect([tour, isCut, takes]).toEqual([[], true, []])
  expect(Date.now() - begun).toBeLessThan(45_000)
}, 60_000)
