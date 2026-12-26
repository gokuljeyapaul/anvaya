import { symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { byUs, REPOSITORY, standInGitHub } from '../support/github-api'
import { EVIL, flow, result, step } from '../support/integrate'
import { runWith } from '../support/integrate-run'
import type { GitHub, Plan } from '../support/integrate-run'
import { temporaryFolders } from '../support/temporary'

const newFolder = temporaryFolders()
let github: GitHub
beforeAll(async () => void (github = await standInGitHub()))
const run = async (script: string, plan: Plan = {}) => runWith(github, await newFolder(), script, plan)

describe('who may', () => {
  it('lets two owners in, and says which designs there are to film', async () => {
    const { code, outputs } = await run('may', { sender: 'meera' })
    expect(code).toBe(0)
    expect(outputs).toEqual({ may: 'yes', designs: 'grey', films: 'yes', number: '12', commit: 'abcdef0123' })
  })

  describe('by hand', () => {
    const labels = [{ name: 'integrate-it' }]
    const head = { sha: 'fedcba9876', ref: 'x', repo: { full_name: REPOSITORY } }
    const pushes = [{ after: 'fedcba9876', actor: { login: 'arjun' } }]
    const pull = { number: 12, state: 'open', user: { login: 'arjun' }, labels, head }
    const byHand = (more: object = {}, plan: Plan = {}) =>
      run('may', {
        byHand: '12',
        ...plan,
        known: { pushes, roles: { arjun: 'admin', ravi: 'write' }, pull: { ...pull, ...more } },
      })

    it('an owner can start it for any pull request with the label, also one that began before all this', async () => {
      const { outputs } = await byHand()
      expect(outputs).toEqual({ may: 'yes', designs: 'grey', films: 'yes', number: '12', commit: 'fedcba9876' })
    })

    it.each([
      ['a stranger', {}, { sender: 'stranger' }],
      ['the work of a stranger', { user: { login: 'stranger' } }, {}],
      ['a fork', { head: { ...head, repo: { full_name: 'stranger/anvaya' } } }, {}],
      ['no label', { labels: [] }, {}],
      ['a closed one', { state: 'closed' }, {}],
      ['no number', {}, { byHand: '12/../../13' }],
    ])('nobody starts it for %s', async (_why, more, plan) => {
      expect((await byHand(more, plan)).outputs).toEqual({ may: 'no' })
    })
  })

  it('films nothing again when somebody only marks it ready', async () => {
    expect((await run('may', { action: 'ready_for_review' })).outputs).toMatchObject({ may: 'yes', films: 'no' })
  })

  it.each([
    ['puts the label on', { action: 'labeled', label: 'integrate-it', sender: 'ravi' }],
    ['pushes later', { sender: 'ravi' }],
    ['wrote it', { author: 'ravi' }],
    ['starts an owner’s run again', { again: 'ravi' }],
  ] satisfies [string, Plan][])(
    'starts nothing, but says why, when somebody who may only write %s',
    async (_w, plan) => {
      const known = { roles: { arjun: 'admin', ravi: 'write' } }
      const { outputs, asked } = await run('may', { ...plan, known })
      expect(outputs).toMatchObject({ may: 'write', number: '12' })
      expect(asked.filter((one) => !/^GET \/(?:collaborators|pulls\/12$|activity)/.test(one))).toEqual([])
      const { now } = await run('tell', { ...plan, known, env: { MAY: 'write' } })
      expect(now.comments.map(({ body }) => body)).toEqual([expect.stringMatching(/Only owners.*can start/)])
      expect(now.issues).toEqual([])
    },
  )

  it.each([
    ['somebody who may only read puts the label on', { action: 'labeled', label: 'integrate-it', sender: 'nila' }],
    ['somebody who may only read wrote it', { author: 'nila', sender: 'ravi' }],
    ['a stranger is behind it', { sender: 'stranger' }],
    ['a bot pushes', { sender: 'dependabot[bot]' }],
    ['it comes from a fork', { from: 'stranger/anvaya' }],
    ['the label is off', { labels: [] }],
    ['GitHub can’t say', { known: { fails: /permission/ } }],
  ] satisfies [string, Plan][])('ends quietly when %s', async (_why, plan) => {
    const roles = { arjun: 'admin', ravi: 'write', nila: 'read', 'dependabot[bot]': 'admin' }
    const { code, outputs, asked } = await run('may', {
      ...plan,
      known: { roles, ...('known' in plan ? plan.known : {}) },
    })
    expect(code).toBe(0)
    expect(outputs).toEqual({ may: 'no' })
    expect(asked.filter((one) => !/^GET \/(?:collaborators|pulls\/12$|activity)/.test(one))).toEqual([])
  })
})

describe('being a draft', () => {
  it('stays one, or becomes one', async () => {
    const was = await run('draft')
    expect(was.outputs).toEqual({ draft: 'was' })
    expect(was.asked.filter((one) => !one.startsWith('GET '))).toEqual([])
    const made = await run('draft', { known: { isDraft: false } })
    expect([made.outputs, made.now.isDraft]).toEqual([{ draft: 'made' }, true])
    expect(github.asked.at(-1)?.body).toMatchObject({ variables: { id: 'PR_12' } })
  })

  it.each(['refuses', 'only says so'] as const)('says no without breaking when GitHub %s', async (drafts) => {
    const { code, outputs } = await run('draft', { known: { isDraft: false, drafts } })
    expect([code, outputs]).toEqual([0, { draft: 'no' }])
  })

  it('says no when GitHub doesn’t answer', async () => {
    expect((await run('draft', { known: { fails: /./ } })).outputs).toEqual({ draft: 'no' })
  })
})

const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 1])
const GOOD = { 'grey-ask.gif': 'GIF89a', 'grey-ask-01.jpg': JPG, 'grey-ask.vtt': 'WEBVTT\n' }
const asset = (id: number, name: string) => ({ id, name, type: 'image/gif', bytes: 1 })

describe('keeping the pictures', () => {
  it('puts them in a release of their own, and takes this pull request’s old ones away', async () => {
    const assets = [asset(1, 'pr-12-run-70-1-grey-ask.gif'), asset(2, 'pr-120-run-70-1-grey-ask.gif')]
    const { code, said, now } = await run('keep', { files: GOOD, known: { assets } })
    expect(code, said).toBe(0)
    expect(now.assets?.map(({ name, type }) => `${name} ${type}`).toSorted()).toEqual([
      'pr-12-run-77-2-grey-ask-01.jpg image/jpeg',
      'pr-12-run-77-2-grey-ask.gif image/gif',
      'pr-12-run-77-2-grey-ask.vtt text/vtt',
      'pr-120-run-70-1-grey-ask.gif image/gif',
    ])
  })

  it('makes that release the first time, and never as the latest', async () => {
    const { now } = await run('keep', { files: GOOD })
    expect(now.assets).toHaveLength(3)
    const made = github.asked.find(({ method, path }) => method === 'POST' && path === '/releases')
    expect(made?.body).toMatchObject({ tag_name: 'films', prerelease: true, make_latest: 'false' })
  })

  it('leaves out whatever isn’t what its name says, and says no names', async () => {
    const files = {
      ...GOOD,
      'grey-listen.gif': '<script>',
      'evil.html': '<script>',
      'grey-$(id).gif': 'GIF89a',
      '::warning::x.gif': 'GIF89a',
    }
    const { now, said } = await run('keep', { files })
    expect(now.assets).toHaveLength(3)
    expect(said).not.toMatch(/evil|::|\$\(/)
  })

  it('never follows a link out of the folder', async () => {
    const [film, secret] = [await newFolder(), join(await newFolder(), 'secret')]
    await writeFile(secret, 'GIF89a secret')
    await symlink(secret, join(film, 'grey-ask.gif'))
    await writeFile(join(film, 'grey-ask-01.jpg'), JPG)
    const { now } = await run('keep', { env: { FILM: film } })
    expect(now.assets?.map(({ name }) => name)).toEqual(['pr-12-run-77-2-grey-ask-01.jpg'])
  })

  it('takes everything of a closed pull request away, and nothing of another', async () => {
    const assets = [asset(1, 'pr-12-run-70-1-grey-ask.gif'), asset(2, 'pr-120-run-70-1-grey-ask.gif')]
    expect((await run('clear', { action: 'closed', known: { assets } })).now.assets?.map(({ id }) => id)).toEqual([2])
    const never = await run('clear', { action: 'closed' })
    expect([never.code, never.now.assets]).toEqual([0, null])
  })
})

describe('telling', () => {
  const gap = { kind: 'marked', words: 'A count of stories', flow: 'ask', step: 2 }
  const env = { DESIGNS: 'grey', DRAFT: 'was', FILMS: 'yes' }
  const told = (value: object, more: Plan = {}) =>
    run('tell', { files: { 'result.json': JSON.stringify(value) }, env, ...more })

  it('writes one comment, and changes it the next time', async () => {
    const assets = [asset(1, 'pr-12-run-77-2-grey-ask.gif'), asset(2, 'pr-12-run-77-2-evil.gif')]
    const first = await told(result(), { known: { assets } })
    expect(first.code, first.said).toBe(0)
    expect(first.now.comments).toHaveLength(1)
    const body = first.now.comments[0]?.body ?? ''
    expect(body).toContain(
      `src="https://github.test/${REPOSITORY}/releases/download/films/pr-12-run-77-2-grey-ask.gif"`,
    )
    expect(body).not.toContain('evil.gif')

    const theirs = byUs(30, body, { user: { login: 'stranger', type: 'User' } })
    const { now } = await told(result(), {
      known: { comments: [theirs, byUs(31, body), byUs(32, 'Another workflow')] },
    })
    expect(now.comments.map(({ body }) => body.includes('played to the end'))).toEqual([true, true, false])
    expect(github.asked.filter(({ method }) => method !== 'GET').map(({ path }) => path)).toEqual([
      '/issues/comments/31',
    ])
  })

  it('opens an issue for a gap, and next time only says where it was seen last', async () => {
    const { now } = await told(result({ gaps: [gap] }))
    expect(now.issues).toMatchObject([{ title: 'Backend: A count of stories', labels: ['needs-backend'] }])
    const [issue] = now.issues
    if (!issue) throw new Error('No issue')
    expect(now.comments[0]?.body).toContain(`#${String(issue.number)}`)

    const body = `${issue.body.replace('/runs/77', '/runs/60')}\nAn owner wrote this below.`
    const again = await told(result({ gaps: [gap] }), { known: { issues: [{ ...issue, body }] } })
    expect(again.now.issues).toHaveLength(1)
    expect(again.now.issues[0]?.body).toContain('/runs/77')
    expect(again.now.issues[0]?.body).toContain('An owner wrote this below.')

    const closed = await told(result({ gaps: [gap] }), { known: { issues: [{ ...issue, state: 'closed' }] } })
    expect(closed.now.issues).toHaveLength(1)
    expect(closed.now.issues[0]?.state).toBe('closed')
    expect(github.asked.filter(({ method, path }) => method !== 'GET' && !path.includes('comments'))).toEqual([])
  })

  it('opens none for a screen that isn’t built', async () => {
    const { now } = await told(result({ flows: [flow({ stoppedAt: 2 })] }))
    expect(now.issues).toEqual([])
    expect(now.comments[0]?.body).toContain('stopped at step 2')
  })

  it('tells the rest when there can be no issues', async () => {
    const { code, now } = await told(result({ gaps: [gap] }), { known: { fails: /POST \/issues$/ } })
    expect(code).toBe(1)
    expect(now.comments[0]?.body).toContain('played to the end')
  })

  it.each(EVIL)('repeats nothing that means anything: %j', async (says) => {
    const evil = result({ flows: [flow({ id: 'x', steps: [step(1, { says })] })], gaps: [{ ...gap, words: says }] })
    const { now, said } = await told(evil)
    const all = [now.comments[0]?.body, ...now.issues.flatMap(({ title, body }) => [title, body])].join('\n')
    expect(all).not.toMatch(/@nishthara|https?:\/\/(?:www\.)?evil|www\.evil|<img src=x|\$\(|\$\{\{/)
    expect(said).not.toContain('evil')
  })

  it.each([
    ['nothing came', undefined],
    ['nonsense came', { 'result.json': '{{{' }],
  ])('says so when %s', async (_why, files) => {
    const { code, now } = await run('tell', { env, ...(files && { files }) })
    expect(code).toBe(0)
    expect(now.comments[0]?.body).toContain('couldn’t be filmed')
  })

  it('says that it is a draft now, or asks for it', async () => {
    const made = await told(result(), { env: { ...env, DRAFT: 'made' } })
    expect(made.now.comments[0]?.body).toContain('This PR is a draft now')
    const no = await run('tell', { env: { ...env, DRAFT: 'no' } })
    // Nothing was tried, so the run mustn't look as if all were well.
    expect(no.code).toBe(1)
    expect(no.now.comments[0]?.body).toContain('Please make this PR a draft')
  })

  it('keeps what it said before when somebody marks it ready, and says which comes first', async () => {
    const { now } = await told(result())
    const ready = { action: 'ready_for_review', env: { ...env, DRAFT: 'made', FILMS: 'no' } }
    const after = await run('tell', { ...ready, known: { comments: now.comments } })
    expect(after.now.comments).toHaveLength(1)
    expect(after.now.comments[0]?.body).toMatch(/take the label off first[^]*played to the end/)
    expect((await run('tell', ready)).now.comments).toHaveLength(1)
  })
})
