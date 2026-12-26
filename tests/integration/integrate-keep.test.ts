import { beforeAll, describe, expect, it } from 'vitest'
import { standInGitHub } from '../support/github-api'
import { flow, result, step } from '../support/integrate'
import { runWith } from '../support/integrate-run'
import type { GitHub, Plan } from '../support/integrate-run'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
let github: GitHub
beforeAll(async () => void (github = await standInGitHub()))
const keep = async (plan: Plan) => runWith(github, await newFolder(), 'keep', { env: { WAITS_MS: '1' }, ...plan })

const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 1])
const MP4 = Uint8Array.from([0, 0, 0, 32, ...Buffer.from('ftypisom')])
const ask = {
  'grey-ask.mp4': MP4,
  'grey-ask.gif': 'GIF89a',
  'grey-ask-01.jpg': JPG,
  'grey-ask-02.jpg': JPG,
}
const FILMED = { ...ask, 'grey-whole.mp4': MP4, 'grey-whole.vtt': 'WEBVTT\n' }
const told = (more: object = {}) => ({ 'result.json': JSON.stringify(result(more)) })
const without = (name: string) => Object.fromEntries(Object.entries(FILMED).filter(([one]) => one !== name))
const old = { id: 1, name: 'pr-12-run-70-1-grey-ask.gif', type: 'image/gif', bytes: 6 }

describe('keeping every file', () => {
  it('sends some at the same time', async () => {
    const { code, said, now } = await keep({ files: { ...told(), ...FILMED }, known: { slow: 50 } })
    expect(code, said).toBe(0)
    expect(now.assets).toHaveLength(6)
    expect(github.atOnce()).toBeGreaterThan(1)
    expect(github.atOnce()).toBeLessThanOrEqual(4)
  })

  it.each([
    ['breaks', 502, false],
    ['wants us to wait', 429, false],
    ['wants us to wait, in its other way', 403, false],
    ['leaves half a file behind', 502, true],
  ])('sends one again when GitHub %s', async (_why, status, isHalf) => {
    const failsOnce = { name: 'grey-ask.gif', status, isHalf }
    const { code, said, now } = await keep({ files: { ...told(), ...FILMED }, known: { failsOnce } })
    expect(code, said).toBe(0)
    expect(now.assets?.map(({ name, state }) => `${name} ${String(state)}`).toSorted()).toEqual(
      Object.keys(FILMED)
        .map((name) => `pr-12-run-77-2-${name} uploaded`)
        .toSorted(),
    )
  })

  it('waits as long as GitHub says, and not as long as we would', async () => {
    const failsOnce = { name: 'grey-ask.gif', status: 429, isHalf: false }
    const env = { WAITS_MS: '3600000' }
    const { code, said } = await keep({ files: { ...told(), ...FILMED }, known: { failsOnce }, env })
    expect(code, said).toBe(0)
  })

  it('fails when one can’t be kept, and keeps the others', async () => {
    const known = { fails: /name=.*grey-ask\.gif/, assets: [old] }
    const { code, said, now } = await keep({ files: { ...told(), ...FILMED }, known })
    expect(code).toBe(1)
    expect(said).toContain('Missing: grey-ask.gif')
    expect(now.assets).toHaveLength(5)
    expect(now.assets).not.toContainEqual(old)
  })

  it.each(Object.keys(FILMED))('fails when %s was never made, though the comment would lead there', async (name) => {
    const { code, said } = await keep({ files: { ...told(), ...without(name) } })
    expect(code).toBe(1)
    expect(said).toContain(`Missing: ${name}`)
  })

  it('misses nothing of a story that isn’t there yet, or of a design without step names', async () => {
    const more = flow({ id: 'voice', stoppedAt: 1, steps: [step(1)] })
    const later = await keep({ files: { ...told({ flows: [flow(), more] }), ...FILMED } })
    expect(later.code, later.said).toBe(0)
    const none = await keep({ files: told({ flows: [flow({ stoppedAt: 1, steps: [step(1)] })] }) })
    expect(none.code, none.said).toBe(0)
  })

  it('misses no whole film when only the check for help could be played', async () => {
    const flows = [flow({ stoppedAt: 1, steps: [step(1)] }), flow({ id: 'help', help: 'lines' })]
    const names = ['ask.mp4', 'ask.gif', 'ask-01.jpg', 'help.mp4', 'help.gif', 'help-01.jpg', 'help-02.jpg']
    const bytes = (name: string) => (name.endsWith('gif') ? 'GIF89a' : name.endsWith('jpg') ? JPG : MP4)
    const files = Object.fromEntries(names.map((name) => [`grey-${name}`, bytes(name)]))
    const { code, said } = await keep({ files: { ...told({ flows }), ...files } })
    expect(code, said).toBe(0)
  })

  it('says nothing that somebody else wrote about what is missing', async () => {
    const { code, said } = await keep({ files: { ...told({ flows: [flow(), flow({ id: 'evil' })] }), ...FILMED } })
    expect(code, said).toBe(0)
    expect(said).not.toContain('evil')
  })
})

describe('telling about them', () => {
  it('leads to no file that only half came', async () => {
    const half = { id: 2, name: 'pr-12-run-77-2-grey-ask.gif', type: 'image/gif', bytes: 1, state: 'starter' }
    const env = { DESIGNS: 'grey', DRAFT: 'was', FILMS: 'yes' }
    const { now } = await runWith(github, await newFolder(), 'tell', { files: told(), env, known: { assets: [half] } })
    expect(now.comments[0]?.body).toContain('played to the end')
    expect(now.comments[0]?.body).not.toContain('grey-ask.gif')
  })
})
