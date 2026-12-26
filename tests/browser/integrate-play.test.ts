import { readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { inPage, openBrowser } from '../../scripts/integrate/browser.js'
import { ffmpeg } from '../../scripts/integrate/cut.js'
import { writeWhole } from '../../scripts/integrate/film.js'
import type { Made } from '../../scripts/integrate/film.js'
import { FLOWS } from '../../scripts/integrate/flows.js'
import { TOOTH_STORY } from '../../scripts/integrate/made-up.js'
import { openHouse } from '../../scripts/integrate/house.js'
import { findStep, showRing } from '../../scripts/integrate/look.js'
import { MORE } from '../../scripts/integrate/more-flows.js'
import type { Take } from '../../scripts/integrate/play.js'
import { playDesign } from '../../scripts/integrate/play-design.js'
import { VOICES } from '../support/made/voices'
import { temporaryFolders } from '../support/temporary'

const DESIGN = {
  id: 'grey',
  name: 'Only for trying',
  folder: fileURLToPath(new URL('../support/small-design', import.meta.url)),
}
const newFolder = temporaryFolders()
let browser: Awaited<ReturnType<typeof openBrowser>>
let voice = ''

beforeAll(async () => {
  voice = join(await newFolder(), 'voice.wav')
  await writeFile(voice, VOICES['audio/wav']?.() ?? '')
  browser = await openBrowser(voice)
}, 60_000)
afterAll(() => browser.close())

/** Without any pause, and without making films. */
async function plays(flows: typeof FLOWS) {
  const errors: string[] = []
  const note = (text: string) => Promise.resolve(void errors.push(text))
  const tools = { browser, voice, work: await newFolder(), note, flows, pace: 0, waits: 8000 }
  return { ...(await playDesign(DESIGN, tools)), errors: errors.join('\n') }
}

it('plays every flow with the real backend, and finds only what the backend really lacks', async () => {
  const { flows, gaps, errors } = await plays(FLOWS)
  expect(
    flows.map(({ id, stoppedAt }) => [id, stoppedAt]),
    errors,
  ).toEqual(FLOWS.map(({ id }) => [id, null]))
  expect(flows[0]).toMatchObject({ id: 'help', help: 'lines' })
  expect(gaps).toMatchObject([
    { kind: 'unknown', method: 'GET', route: '/v1/moods/today' },
    { kind: 'marked', words: 'How many stories wait to be told' },
  ])
  // Being signed out is an answer, so it is told to whoever builds the screen, and is no gap.
  expect(errors).toContain('answered 401')
}, 120_000)

it('keeps its ring around what it means, also when the page moves', async () => {
  const tab = await browser.newPhone()
  const page = '<p style="height:40px"></p><button data-step="a.b" style="width:90px;height:50px">Go</button>'
  await inPage(tab, (html: string) => void (document.body.innerHTML = html), page)
  await inPage(tab, findStep, ['a.b'])
  await inPage(tab, showRing, false)
  const above: unknown = await inPage(tab, async () => {
    document.querySelector('p')?.style.setProperty('height', '200px')
    await new Promise((done) => setTimeout(done, 700))
    const [button, ring] = document.querySelectorAll('button, [data-integrate-it=ring]')
    return (button?.getBoundingClientRect().top ?? 0) - (ring?.getBoundingClientRect().top ?? 0)
  })
  expect(Math.round(Number(above))).toBe(6)
  await tab.close()
}, 30_000)

it('looks for the other stories in what was built, and takes no time over one that isn’t there', async () => {
  const { flows, errors } = await plays(MORE)
  expect(
    flows.map(({ id, stoppedAt }) => [id, stoppedAt]),
    errors,
  ).toEqual(MORE.map(({ id }) => [id, 1]))
}, 60_000)

it('lets the family in that a story needs, each on a phone of their own', async () => {
  const house = await openHouse('http://localhost:5999', voice)
  try {
    // Without a film before it, nobody has told a story for the child yet.
    expect(await house.hasNews()).toBe(false)
    expect(await house.comesFirst('child')).toEqual({ title: TOOTH_STORY, show: 'approved' })
    for (const { id } of MORE) if (id !== 'child') await house.comesFirst(id)
    const sessions = await Promise.all(
      ['Arjun', 'Appa', 'Amma'].map(async (name) => new Map(await house.sessionOf(name)).get('__Host-session')),
    )
    expect(sessions).not.toContain(undefined)
    expect(new Set(sessions).size).toBe(3)
    // Each phone is signed in by itself, so one in a child's hand holds up no other.
    expect(new Map(await house.sessionOf('Arjun')).get('__Host-session')).not.toBe(sessions[0])
  } finally {
    await house.close()
  }
}, 60_000)

it('brings out what lies half under a bar, so that a tap reaches it', async () => {
  const tab = await browser.newPhone()
  const { innerWidth: wide, innerHeight: high } = (await inPage(tab, () => ({ innerWidth, innerHeight }))) as Record<
    'innerWidth' | 'innerHeight',
    number
  >
  const page = `<p style="height:${String(high - 90)}px"></p><button data-step="a.b" style="height:50px">Go</button>
    <p style="height:900px"></p><nav style="position:fixed;left:0;bottom:0;width:${String(wide)}px;height:70px;background:#fff">Home</nav>`
  await inPage(tab, (html: string) => void (document.body.innerHTML = html), page)
  const { y, height } = (await inPage(tab, findStep, ['a.b'])) as { y: number; height: number }
  expect(y + height).toBeLessThan(high - 70)
  await tab.close()
}, 30_000)

it('begins at 1 with the first thing that is there, and leaves out how the page came', async () => {
  const ask = FLOWS.find(({ id }) => id === 'ask')
  if (!ask) throw new Error('No flows')
  const takes: Take[] = []
  const tools = { browser, voice, work: await newFolder(), note: () => Promise.resolve(), pace: 0, waits: 8000 }
  const onTake = (take: Take) => Promise.resolve(void takes.push(take))
  await playDesign(DESIGN, { ...tools, flows: [{ ...ask, steps: ask.steps.slice(0, 3) }], onTake })
  const [take] = takes
  // The step before it is optional, and this design has none.
  expect(take?.steps.map(({ n, name }) => [n, name])).toEqual([
    [1, 'sign-in.email'],
    [2, 'sign-in.password'],
  ])
  expect(take?.waits[0]?.from).toBe(0)
  expect(take?.steps[0]?.at).toBeLessThan((take?.waits[0]?.to ?? 0) + 200)
}, 60_000)

it('stops at the step that has to be there, not at one before it that may be missing', async () => {
  const steps = [
    { name: 'nobody.has-this', does: 'tap' as const, optional: true, says: 'It may be there' },
    { name: 'nobody.has-that', does: 'tap' as const, says: 'It has to be there' },
  ]
  const { flows } = await plays([{ id: 'ask', title: 'Nothing', on: 'A phone', steps }])
  expect(flows).toMatchObject([{ stoppedAt: 1, steps: [{ n: 1, name: 'nobody.has-that' }] }])
}, 60_000)

it('stops at a step that isn’t there, and still plays the other flows', async () => {
  const [ask, answer] = ['ask', 'answer'].map((id) => FLOWS.find((one) => one.id === id))
  if (!ask || !answer) throw new Error('No flows')
  const missing = { name: 'ask.with-a-picture', does: 'tap' as const, says: 'He adds a picture' }
  const { flows, gaps } = await plays([
    { ...ask, steps: [...ask.steps.slice(0, 5), missing, ...ask.steps.slice(5)] },
    answer,
  ])
  expect(flows.map(({ stoppedAt }) => stoppedAt)).toEqual([5, null])
  expect(flows[0]?.steps.at(-1)).toMatchObject({ n: 5, name: 'ask.with-a-picture' })
  // Something that isn't built yet is no gap of the backend's, so only the two of the page itself are there.
  expect(gaps.map(({ kind }) => kind)).toEqual(['unknown', 'marked'])
}, 120_000)

it('ends by itself in the middle of a flow when the time is up, and keeps what was played', async () => {
  const [help, begin] = FLOWS
  if (!help || !begin) throw new Error('No flows')
  const slow = { ...begin, steps: [{ name: 'nobody.has-this', does: 'tap' as const, says: 'It never comes' }] }
  const errors: string[] = []
  const taken: string[] = []
  const began = Date.now()
  const stop = new AbortController()
  const { flows, gaps } = await playDesign(DESIGN, {
    ...{
      browser,
      voice,
      work: await newFolder(),
      pace: 0,
      waits: 60_000,
      flows: [help, slow, begin],
    },
    note: (text) => Promise.resolve(void errors.push(text)),
    stop: stop.signal,
    onTake: ({ id }) => {
      taken.push(id)
      setTimeout(() => {
        stop.abort()
      }, 2000)
      return Promise.resolve()
    },
  })
  expect([taken, flows.map(({ id }) => id)]).toEqual([['help'], ['help']])
  // What the backend lacks is still told.
  expect(gaps.map(({ kind }) => kind)).toEqual(['unknown', 'marked'])
  expect(errors.filter((text) => text === 'grey-begin: the time was up')).toHaveLength(2)
  expect(Date.now() - began).toBeLessThan(45_000)
}, 60_000)

it('has a whole film after each one, so that being ended loses only what isn’t cut yet', async () => {
  const [folder, out] = [await newFolder(), await newFolder()]
  const to = join(out, 'grey-whole')
  const films: Made[] = []
  const lengths = []
  for (const name of ['one', 'two']) {
    const film = join(folder, `${name}.mp4`)
    await ffmpeg('-f', 'lavfi', '-i', 'color=red:s=64x64:r=25:d=1', '-c:v', 'libx264', film)
    films.push({ film, length: 1000, lines: [{ n: 1, says: name, from: 0, to: 1000 }] })
    await writeWhole(films, folder, to)
    lengths.push((await stat(`${to}.mp4`)).size)
  }
  expect(lengths[1]).toBeGreaterThan(lengths[0] ?? Infinity)
  expect(await readFile(`${to}.vtt`, 'utf8')).toMatch(/one[^]*two/)
  expect((await readdir(out)).toSorted()).toEqual(['grey-whole.mp4', 'grey-whole.vtt'])
}, 60_000)
