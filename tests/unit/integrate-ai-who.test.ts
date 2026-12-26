import { describe, expect, it } from 'vitest'
import { mayIntegrate } from '../../scripts/integrate/ai/may'
import { settings } from '../../scripts/integrate/ai/settings'

const SHA = 'a'.repeat(40)
const labeled = (login: string, name = settings.label) => ({ event: 'labeled', label: { name }, actor: { login } })
const good = {
  repository: 'nishthara/anvaya',
  run: { sha: SHA, people: ['nishthara', 'nishthara'] as (string | undefined)[], isFilmed: true, isFresh: true },
  pull: {
    number: 70,
    state: 'open',
    draft: true,
    base: { ref: 'main' },
    head: { sha: SHA, repo: { full_name: 'nishthara/anvaya' } },
    user: { login: 'designer' },
    labels: [{ name: settings.label }],
  },
  events: [labeled('nishthara')],
  turnsToday: 0,
  doneIn: null as string | null,
}
type Asked = typeof good
const MAY = new Map([
  ['nishthara', 'admin'],
  ['designer', 'admin'],
  ['helper', 'write'],
])
const look = (login: string) =>
  Promise.resolve({ status: 200, body: { permission: MAY.get(login) ?? 'read', user: { login, type: 'User' } } })
const why = async (change: (asked: Asked) => unknown) => {
  const asked = structuredClone(good)
  change(asked)
  const said = await mayIntegrate(asked, look)
  return said.go ? 'go' : said.why
}

describe('who may have a pull request integrated', () => {
  it('an owner, for a pull request of an owner, in this repository', async () => {
    expect(await why(() => null)).toBe('go')
  })

  it.each<[string, (asked: Asked) => unknown, RegExp]>([
    ['it comes from a fork', (a) => (a.pull.head.repo.full_name = 'stranger/anvaya'), /another repository/],
    ['the fork is gone', (a) => (a.pull.head.repo = null as never), /another repository/],
    ['it is closed', (a) => (a.pull.state = 'closed'), /open/],
    ['the label was taken off', (a) => (a.pull.labels = []), /label/],
    ['a helper put the label on', (a) => (a.events = [labeled('helper')]), /owner/],
    ['a helper put it on last', (a) => a.events.push(labeled('helper')), /owner/],
    ['an owner put on only another label', (a) => (a.events = [labeled('nishthara', 'bug')]), /owner/],
    ['nobody knows who put it on', (a) => (a.events = []), /owner/],
    ['a stranger wrote it', (a) => (a.pull.user.login = 'stranger'), /owner/],
    ['a helper pushed to it', (a) => (a.run.people[0] = 'helper'), /owner/],
    ['a helper ran it again', (a) => a.run.people.push('helper'), /owner/],
    ['nobody knows who pushed', (a) => a.run.people.push(undefined), /owner/],
    ['it is no draft', (a) => (a.pull.draft = false), /draft/],
    ['it is meant for another branch', (a) => (a.pull.base.ref = 'other'), /another branch/],
    ['it was not filmed', (a) => (a.run.isFilmed = false), /filmed/],
    ['the run is old', (a) => (a.run.isFresh = false), /another day/],
    ['somebody is called constructor', (a) => (a.pull.user.login = 'constructor'), /owner/],
    ['it has a newer commit', (a) => (a.pull.head.sha = 'b'.repeat(40)), /newer/],
    ['the commit is no commit', (a) => (a.run.sha = a.pull.head.sha = '--upload-pack=x'), /commit/],
    ['this commit was integrated already', (a) => (a.doneIn = 'integrated/70-2'), /integrated\/70-2/],
    ['there were enough today', (a) => (a.turnsToday = settings.turnsInADay), /today/],
  ])('not when %s', async (_name, change, reason) => {
    expect(await why(change)).toMatch(reason)
  })
})
