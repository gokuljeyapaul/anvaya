import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { openBrowser } from '../../scripts/integrate/browser.js'
import { FLOWS } from '../../scripts/integrate/flows.js'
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
  expect(gaps).toMatchObject([
    { kind: 'unknown', method: 'GET', route: '/v1/moods/today' },
    { kind: 'marked', words: 'How many stories wait to be told' },
  ])
  // Being signed out is an answer, so it is told to whoever builds the screen, and is no gap.
  expect(errors).toContain('answered 401')
}, 120_000)

it('stops at a step that isn’t there, and still plays the other flows', async () => {
  const [ask, answer] = FLOWS
  if (!ask || !answer) throw new Error('No flows')
  const missing = { name: 'ask.with-a-picture', does: 'tap' as const, says: 'He adds a picture' }
  const { flows, gaps } = await plays([
    { ...ask, steps: [...ask.steps.slice(0, 4), missing, ...ask.steps.slice(4)] },
    answer,
  ])
  expect(flows.map(({ stoppedAt }) => stoppedAt)).toEqual([5, null])
  expect(flows[0]?.steps.at(-1)).toMatchObject({ n: 5, name: 'ask.with-a-picture' })
  expect(gaps.filter(({ step }) => step === 5)).toEqual([])
}, 120_000)
