import { runInNewContext } from 'node:vm'
import { beforeAll, describe, expect, it } from 'vitest'
import { BEGINS_WITHIN_MS, BOTH_TAKES_MS, ENDS_AFTER_MS } from '../../scripts/integrate/film.js'
import { SENDS_WITHIN_MS } from '../../scripts/integrate/send.js'
import { inside, listIn, readWorkflow, stepsOf, textOf, words } from '../support/workflow'
import type { Settings } from '../support/workflow'

const HOME = 'family/anvaya'
let workflow: Settings
let player: Settings
const job = (name: string) => inside(inside(workflow.jobs)[name])
const play = () => inside(inside(player.jobs).play)

beforeAll(async () => {
  workflow = await readWorkflow('integrate-it.yml')
  player = await readWorkflow('play.yml')
})

interface Told {
  action?: string
  /** Started by hand, from this branch. */
  byHand?: string
  label?: string
  labels?: string[]
  from?: string
}
/** What GitHub makes of a condition, for the few things that ours use. */
function works(
  expression: string,
  { action, byHand, label, labels = ['integrate-it'], from = HOME }: Told,
  more: object = {},
) {
  const github = {
    repository: HOME,
    run_id: '77',
    event_name: byHand === undefined ? 'pull_request' : 'workflow_dispatch',
    ref: byHand ?? 'refs/pull/12/merge',
    event: {
      action,
      label: { name: label },
      // GitHub finds nothing where nothing is, and doesn't mind.
      pull_request:
        byHand === undefined
          ? { number: 12, labels, head: { repo: { full_name: from } } }
          : { labels: [], head: { repo: {} } },
    },
  }
  const contains = (all: string[], one: string) => all.includes(one)
  const plain = expression.replace(/^\$\{\{(.*)\}\}$/, '$1').replaceAll('labels.*.name', 'labels')
  return runInNewContext(plain, {
    github,
    inputs: { number: '12' },
    contains,
    cancelled: () => false,
    ...more,
  }) as unknown
}

describe('integrate-it', () => {
  it('begins with a pull request or by hand, and never with the rights of our main branch for a stranger', async () => {
    const on = inside(workflow.on)
    expect(Object.keys(on)).toEqual(['pull_request', 'workflow_dispatch'])
    const types = ['labeled', 'synchronize', 'reopened', 'ready_for_review', 'closed']
    expect(listIn(inside(on.pull_request).types)).toEqual(types)
    for (const name of ['integrate-it.yml', 'play.yml']) {
      const text = await textOf(name)
      expect(text).not.toMatch(/pull_request_target|secrets|environment:|inherit/)
    }
  })

  it('asks who may before anything else, and only when it was asked for', () => {
    const asks = (told: Told) => Boolean(works(words(job('may').if), told))
    expect(asks({ action: 'labeled', label: 'integrate-it' })).toBe(true)
    expect(asks({ action: 'synchronize' })).toBe(true)
    expect(asks({ action: 'ready_for_review' })).toBe(true)
    expect(asks({ action: 'labeled', label: 'web' })).toBe(false)
    expect(asks({ action: 'synchronize', labels: [] })).toBe(false)
    expect(asks({ action: 'synchronize', from: 'stranger/anvaya' })).toBe(false)
    expect(asks({ action: 'closed' })).toBe(false)
    expect(asks({ byHand: 'refs/heads/main' })).toBe(true)
    expect(asks({ byHand: 'refs/heads/another' })).toBe(false)
    for (const name of ['draft', 'split', 'film', 'keep', 'tell']) {
      expect(listIn(job(name).needs), name).toContain('may')
      const needs = (may: string) => ({
        needs: {
          may: { result: 'success', outputs: { may, designs: 'grey', films: 'yes' } },
          draft: { result: 'success', outputs: { draft: 'made' } },
          film: { result: 'success' },
        },
      })
      const told = { action: 'synchronize' }
      expect(Boolean(works(words(job(name).if), told, needs('yes'))), name).toBe(true)
      // Somebody who works here is told why nothing happens, and that is all.
      expect(Boolean(works(words(job(name).if), told, needs('write'))), name).toBe(name === 'tell')
      for (const may of ['no', '']) expect(Boolean(works(words(job(name).if), told, needs(may))), name).toBe(false)
    }
  })

  it('films nothing that isn’t a draft, and nothing twice when somebody only marks it ready', () => {
    const films = (draft: string, designs = 'grey', wanted = 'yes') =>
      Boolean(
        works(
          words(job('film').if),
          { action: 'synchronize' },
          {
            needs: {
              may: { result: 'success', outputs: { may: 'yes', designs, films: wanted } },
              draft: { result: 'success', outputs: { draft } },
            },
          },
        ),
      )
    expect(films('was')).toBe(true)
    expect(films('made')).toBe(true)
    expect([films('no'), films(''), films('was', ''), films('was', 'grey', 'no')]).toEqual([false, false, false, false])
  })

  it('gives each job only what it needs', () => {
    expect(workflow.permissions).toEqual({})
    expect(job('may').permissions).toEqual({ contents: 'read', 'pull-requests': 'read' })
    expect(job('draft').permissions).toEqual({ contents: 'write', 'pull-requests': 'write' })
    expect(job('film').permissions).toEqual({ contents: 'read' })
    expect(job('keep').permissions).toEqual({ contents: 'write', 'pull-requests': 'read' })
    // The backend's part goes into a branch of its own, and only the job that never has the code may write one.
    expect(job('split').permissions).toEqual({ contents: 'write', 'pull-requests': 'read' })
    const tells = { checks: 'read', contents: 'read', issues: 'write', 'pull-requests': 'write' }
    expect(job('tell').permissions).toEqual(tells)
    expect(job('clear').permissions).toEqual({ contents: 'write', 'pull-requests': 'write' })
  })

  it('lets no job with rights see the code of the pull request, or install anything', () => {
    for (const name of ['may', 'draft', 'split', 'keep', 'tell', 'clear']) {
      const steps = stepsOf(job(name))
      const [checkout = {}] = steps
      expect(words(checkout.uses), name).toContain('actions/checkout@')
      expect(checkout.with, name).toEqual({
        ref: '${{ github.event.repository.default_branch }}',
        'persist-credentials': 'false',
        'sparse-checkout': 'scripts/integrate',
      })
      expect(steps.filter(({ uses }) => words(uses).includes('checkout'))).toHaveLength(1)
      for (const { run, uses } of steps) {
        expect(words(run)).toMatch(/^(?:node scripts\/integrate\/[a-z-]+\.js)?$/)
        expect(words(uses)).toMatch(/^(?:actions\/(?:checkout|setup-node|download-artifact)@[0-9a-f]{40})?$/)
      }
    }
  })

  it('never puts anything from GitHub into a script', async () => {
    for (const one of [workflow, player]) {
      const steps = Object.values(inside(one.jobs)).flatMap((job) => stepsOf(inside(job)))
      for (const { run } of steps) expect(words(run)).not.toContain('${{')
    }
    // Not even as a setting: a branch, a title or a name is read as data, from GitHub's own file.
    const text = (await textOf('integrate-it.yml')) + (await textOf('play.yml'))
    expect(text).not.toMatch(/head_ref|head\.ref|\.title|\.body|\.login/)
  })

  it('has one run for each pull request, which another label can’t end', () => {
    const { group, ...how } = inside(workflow.concurrency)
    expect(how).toEqual({ 'cancel-in-progress': 'true' })
    const groupOf = (told: Told) =>
      words(group).replaceAll(/\$\{\{(.*?)\}\}/g, (_all, one: string) => String(works(one, told)))
    const film = groupOf({ action: 'synchronize' })
    expect(groupOf({ action: 'labeled', label: 'integrate-it' })).toBe(film)
    expect(groupOf({ action: 'closed' })).toBe(film)
    expect(groupOf({ byHand: 'refs/heads/main' })).toBe(film)
    expect(groupOf({ action: 'labeled', label: 'web' })).not.toBe(film)
    expect(groupOf({ action: 'ready_for_review' })).not.toBe(film)
  })

  it('is over in time, and before GitHub ends it', () => {
    const minutes = (one: Settings) => Number(words(one['timeout-minutes']))
    const all = ['may', 'draft', 'tell'].map((name) => minutes(job(name)))
    expect(all.reduce((sum, one) => sum + one, 0)).toBeLessThanOrEqual(4)
    // Nine films with all their pictures are about 120 files. It stops sending by itself, and still says what is missing.
    expect(minutes(job('keep'))).toBe(10)
    expect(SENDS_WITHIN_MS / 60_000).toBeLessThanOrEqual(minutes(job('keep')) - 3)
    // The player ends by itself long before. Were it to hang, only its step ends, and what it made is still kept.
    const film = stepsOf(play()).find(({ run }) => words(run).includes('film.js')) ?? {}
    expect(minutes(play())).toBe(18)
    const [longest] = [BEGINS_WITHIN_MS + BOTH_TAKES_MS + ENDS_AFTER_MS].map((ms) => ms / 60_000)
    expect(minutes(film)).toBeGreaterThanOrEqual((longest ?? 0) + 4)
    expect(minutes(film)).toBeLessThanOrEqual(15)
    // Beside the film.
    expect(minutes(job('split'))).toBeLessThanOrEqual(2)
    expect(minutes(job('clear'))).toBeLessThanOrEqual(5)
  })
})

describe('the player', () => {
  it('is a part that others can use, and may only read', () => {
    const on = inside(player.on)
    expect(Object.keys(on)).toEqual(['workflow_call'])
    expect(Object.keys(inside(inside(on.workflow_call).inputs)).toSorted()).toEqual([
      'commit',
      'designs',
      'exactly',
      'patch',
    ])
    expect(player.permissions).toEqual({ contents: 'read' })
    expect(play().permissions).toBeUndefined()
    expect(words(job('film').uses)).toBe('./.github/workflows/play.yml')
  })

  it('has no cache anywhere, because the deploy with the live keys would read what was put into it', async () => {
    for (const name of ['integrate-it.yml', 'play.yml']) {
      expect((await textOf(name)).replaceAll('package-manager-cache: false', '')).not.toMatch(
        /^[^#]*cache(?!-mode: none$)/im,
      )
    }
    // Left to itself, setup-node may keep one.
    const node = stepsOf(play()).filter(({ uses }) => words(uses).includes('setup-node'))
    expect(node.map((step) => inside(step.with)['package-manager-cache'])).toEqual(['false'])
  })

  it('gives the code it plays no token, and keeps what it made for a week at most', () => {
    const steps = stepsOf(play())
    const checkout = steps.find(({ uses }) => words(uses).includes('checkout'))
    expect(inside(checkout?.with)).toEqual({
      // A release is filmed exactly as it is, and a pull request together with main.
      ref: '${{ inputs.exactly && inputs.commit || github.event.repository.default_branch }}',
      'fetch-depth': '0',
      'persist-credentials': 'false',
    })
    // So the backend is always the newest, whichever branch the pull request is meant for.
    const together = steps.find(({ run }) => words(run).includes('put-together'))
    // What main was before is kept, to play with its backend too. A model's changes are only about screens.
    expect(inside(together?.env)).toEqual({
      COMMIT: '${{ inputs.commit }}',
      EXACTLY: '${{ inputs.exactly }}',
      PATCH: '${{ inputs.patch }}',
    })
    expect(words(together?.run)).toMatch(/AGAINST=\$\(git rev-parse HEAD\)[^]*put-together\.js/)
    for (const { env, run } of steps) {
      expect(JSON.stringify(inside(env))).not.toMatch(/token/i)
      if (words(run).includes('npm')) expect(words(run)).toBe('npm ci --ignore-scripts')
    }
    const kept = steps.find(({ uses }) => words(uses).includes('upload-artifact'))
    expect(Number(words(inside(kept?.with)['retention-days']))).toBeLessThanOrEqual(7)
    expect(words(kept?.if)).toContain('!cancelled()')
  })
})
