import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { main } from '../../evals/main'
import { PRODUCTS } from '../../evals/support/steps'
import type { Step } from '../../evals/support/steps'
import { PACE } from '../../evals/support/until-done'
import { ERROR_PAGE, standInSarvam, TROUBLES } from '../support/stand-in-sarvam'
import type { StandIn, Trouble } from '../support/stand-in-sarvam'

// Making real sound needs ffmpeg, which not every machine has. A real one is rehearsed by hand.
vi.mock('../../evals/support/phone', () => {
  const wav = new Uint8Array(44)
  wav.set(new TextEncoder().encode('RIFF\0\0\0\0WAVEfmt '))
  const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])
  const onAPhone = (sound: ArrayBuffer) => new Uint8Array([...webm, ...new Uint8Array(sound)])
  return { START_OF_WEBM: webm, START_OF_WAV: wav, madeVoice: () => wav, onAPhone, secondsOf: () => 6 }
})

// All 18 cases, several times over. On a busy machine that takes more than the usual five seconds.
vi.setConfig({ testTimeout: 30_000 })

const NEW = ['dictation', 'pages', 'letters', 'copied-voice']
const PRACTICE = ['--ask-sarvam', ...NEW, '--yes']
const HELD_BACK = [...PRACTICE, '--held-back']
const STEPS: Step[] = [
  ...(['say', 'dictate', 'letter', 'forget', 'read', 'reading', 'words', 'translate', 'clone'] as const),
  ...(['create', 'links', 'upload', 'hear', 'hearing', 'found', 'heard'] as const),
]
const KEY = 'sk-a-real-key'

let folder: string
let sarvam: StandIn
let printed: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'evals-'))
  vi.stubEnv('EVALS_FOLDER', folder)
  vi.stubEnv('SARVAM_API_KEY', KEY)
  sarvam = standInSarvam()
  vi.stubGlobal('fetch', (...args: Parameters<typeof fetch>) => sarvam.fetch(...args))
  printed = ''
  vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
    printed += String(text)
    return true
  })
  PACE.ms = 0
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  rmSync(folder, { recursive: true })
})

const files = () => readdirSync(folder, { recursive: true, encoding: 'utf8' })
/** Every run is noted in `.runs`, even one that asked nothing. */
const recordings = () => files().filter((name) => name.endsWith('.json') && !name.startsWith('.runs'))
const spent = () => Number(/Spent ₹([\d.]+) in all/u.exec(printed)?.[1])
const contents = () =>
  files()
    .filter((name) => /\.(json|saved)$/u.test(name))
    .map((name) => readFileSync(join(folder, name), 'utf8'))
    .join('\n')
/** Asks all 18, in the two runs they belong to. */
async function askAll(most = '7', ...more: string[]): Promise<void> {
  for (const run of [PRACTICE, HELD_BACK]) {
    printed = ''
    await main([...run, '--most', most, ...more])
  }
}
/** Again and again, until that gives nothing new. */
async function keepAsking(most = '7', ...more: string[]): Promise<void> {
  const progress = () => sarvam.paid.length + recordings().length + sarvam.deleted.length
  for (let before = -1; before < progress();) {
    before = progress()
    await askAll(most, ...more)
  }
}
const twice = () => sarvam.paid.filter((one, i) => sarvam.paid.indexOf(one) !== i)
const expectNothingSecret = () => {
  for (const secret of [KEY, 'swapped-on-the-way', 'secret-signature', 'some-account', 'subscription-key']) {
    expect(contents() + printed).not.toContain(secret)
  }
}

describe('a paid run', () => {
  it('asks the practice cases, then the held-back ones, and each only once', async () => {
    await main([...PRACTICE, '--most', '7'])
    expect(recordings()).toHaveLength(7)
    expect(sarvam.deleted).toHaveLength(2)
    await main([...HELD_BACK, '--most', '7'])
    expect(recordings()).toHaveLength(18)
    expect(sarvam.deleted).toHaveLength(5)
    expect(printed).toMatch(/Dictate ₹[\d.]+, .*Document AI ₹2\.50, .*in all ₹[\d.]+ of ₹7/u)
    expectNothingSecret()

    const paid = sarvam.paid.length
    await askAll()
    expect(sarvam.paid).toHaveLength(paid)
    // Even when the recordings are gone, what was paid for isn't.
    rmSync(join(folder, 'recorded'), { recursive: true })
    await askAll()
    expect(recordings()).toHaveLength(18)
    expect(sarvam.paid).toHaveLength(paid)
  })

  it.each([
    ['no limit', PRACTICE],
    ['no yes', [...PRACTICE.slice(0, -1), '--most', '7']],
    ['a limit that is not an amount', [...PRACTICE, '--most', 'seven']],
    ['a limit without an amount', [...PRACTICE, '--most']],
    ['a mistyped flag', [...PRACTICE, '--most', '7', '--held-bcak']],
  ])('spends nothing with %s', async (_what, args) => {
    await main(args)
    expect(sarvam.seen).toEqual([])
  })

  it('never goes past the limit, also over several runs, and goes on with a higher one', async () => {
    for (let run = 0; run < 3; run += 1) {
      printed = ''
      await main([...PRACTICE, '--most', '1'])
      expect(spent()).toBeGreaterThan(0)
      expect(spent()).toBeLessThanOrEqual(1)
    }
    expect(printed).toContain('Not finished')
    await keepAsking()
    expect(recordings()).toHaveLength(18)
    expect(twice()).toEqual([])
  })

  it('stops when asked to, and goes on later', async () => {
    sarvam.plan((step) => {
      if (step === 'read') process.emit('SIGINT')
      return null
    })
    await main([...PRACTICE, '--most', '7'])
    expect(sarvam.paid.filter((one) => one.startsWith('read'))).toHaveLength(1)
    expect(printed).toContain('You asked to stop')
    sarvam.plan(() => null)
    await keepAsking()
    expect(recordings()).toHaveLength(18)
    expect(twice()).toEqual([])
  })
})

const LOOKS: Step[] = ['letter', 'reading', 'words', 'hearing', 'found', 'heard']
it.each(Object.keys(TROUBLES) as Trouble[])('while looking, %s is forgiven without starting again', async (trouble) => {
  sarvam.plan((step, times) => (LOOKS.includes(step) && times % 2 === 1 ? trouble : null))
  await askAll()
  expect(recordings()).toHaveLength(18)
  expect(twice()).toEqual([])
})

it('gives up looking after a while, and lists what Dictate still has', async () => {
  sarvam.plan((step) => (step === 'letter' ? 'an error page' : null))
  await askAll()
  expect(recordings()).toHaveLength(13)
  expect(sarvam.seen.filter((step) => step === 'letter')).toHaveLength(5 * 12)
  expect(printed).toMatch(/Still at Dictate.*\n {2}letter-\d+ \(its answer is still to come\)/u)
})

const KINDS = Object.keys(TROUBLES) as Trouble[]
/** Every trouble at every step takes minutes, so usually each step gets one. Before a paid run: EVERY_TROUBLE=yes. */
const PLANTED = STEPS.flatMap((step, i) =>
  KINDS.filter((_, kind) => process.env.EVERY_TROUBLE !== undefined || kind === i % KINDS.length).map(
    (kind) => [kind, step] as const,
  ),
)

describe.each(PLANTED)('when there is %s at "%s"', (trouble, step) => {
  const isLost = PRODUCTS[step] !== undefined && step !== 'hear' && trouble !== 'a busy server'

  it('once for every case, nothing is paid for twice, and everything is there in the end', async () => {
    const met = new Set<string>()
    sarvam.plan((one, times) => {
      if (one !== step || times % 2 === 0) return null
      met.add(String(times))
      return trouble
    })
    await keepAsking()
    sarvam.plan(() => null)
    expect(met.size).toBeGreaterThan(0)
    await keepAsking()
    expect(twice()).toEqual([])
    expect(spent()).toBeLessThanOrEqual(7)
    if (isLost) {
      expect(recordings().length).toBeLessThan(18)
      expect(printed).toContain('--ask-lost')
      await keepAsking('14', '--ask-lost')
    }
    expect(recordings()).toHaveLength(18)
    expect(sarvam.deleted).toHaveLength(5)
    expect(contents()).not.toContain('Nothing was written')
    expect(readFileSync(join(folder, 'recorded/sarvam/pages/rasam.json'), 'utf8')).not.toContain(ERROR_PAGE)
    expectNothingSecret()
  })

  it('and the run dies there, the next one goes on from what was saved', async () => {
    let isDead = false
    sarvam.plan((one) => {
      const first = !isDead && one === step
      isDead ||= first
      return first ? trouble : isDead ? 'the connection drops before' : null
    })
    await askAll()
    const paid = sarvam.paid.length
    sarvam.plan(() => null)
    await keepAsking()
    expect(sarvam.paid.length).toBeGreaterThanOrEqual(paid)
    expect(twice()).toEqual([])
    await keepAsking('14', '--ask-lost')
    expect(recordings()).toHaveLength(18)
    expect(sarvam.deleted).toHaveLength(5)
  })
})
