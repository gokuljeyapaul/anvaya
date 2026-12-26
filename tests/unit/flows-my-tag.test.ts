import { describe, expect, it } from 'vitest'
import { createCircle } from '../../web/src/flows/circle'
import { createInvite } from '../../web/src/flows/invite'
import { createMyTag } from '../../web/src/flows/my-tag'
import { loadHome } from '../../web/src/flows/home'
import { no, scripted, yes } from '../support/flows'

const list = (...items: unknown[]) => yes({ items, next: null })
const done = yes({ done: true })
const member = (id: string) => ({ id, name: id, callName: null, joined: true, role: 'core' })
const FAMILY = { id: 'family', name: 'The family', withoutChildren: false, members: [member('arjun'), member('appa')] }
const KUTTIMA = { id: 'k', name: 'Kuttima', parents: [] }
const suggested = { id: 't', of: { kind: 'child', id: 'k', name: 'Kuttima' }, what: 'dad' }

const opened = async (answers: object = {}) => {
  const backend = scripted({
    ...{ seeProfile: yes({ id: 'arjun', name: 'Arjun' }), seeCircle: yes(FAMILY) },
    ...{ seeMyTag: yes({ me: 'arjun', tag: null, suggested }), seeCircleChildren: list(), seeChildren: list(KUTTIMA) },
    ...answers,
  })
  const flow = createMyTag(backend.call, 'family' as never)
  await flow.open()
  return { ...backend, flow }
}

describe('who somebody is in a circle', () => {
  it('begins with what was suggested, which only their yes makes theirs', async () => {
    const { flow, asked, answers } = await opened({ setMyTag: yes({ tag: suggested, suggested: null }) })
    expect(flow.now()).toMatchObject({
      show: 'ready',
      data: { me: 'arjun', tag: null, suggested, others: [{ id: 'appa' }] },
    })
    answers.seeMyTag = yes({ me: 'arjun', tag: suggested, suggested: null })
    await flow.agree()
    const tag = { of: { kind: 'child', id: 'k' }, what: 'dad' }
    expect(asked).toContainEqual({ name: 'setMyTag', input: { circleId: 'family', tag } })
    expect(flow.now()).toMatchObject({ data: { tag: suggested, suggested: null, doing: 'saved' } })
  })

  it('can be in their own words, or nothing', async () => {
    const { flow, asked } = await opened({ setMyTag: yes({}), removeMyTag: done })
    await flow.say({ words: ' Chotu ' })
    expect(asked).toContainEqual({ name: 'setMyTag', input: { circleId: 'family', tag: { words: 'Chotu' } } })
    expect(await flow.say({ words: ' ' })).toBe(false)
    expect(flow.now()).toMatchObject({ data: { trouble: 'words' } })
    await flow.remove()
    expect(asked).toContainEqual({ name: 'removeMyTag', input: { circleId: 'family' } })
  })

  it('names their own child, and others only where they are allowed', async () => {
    const theirs = { id: 'b', name: 'Bujji', parents: [{ personId: 'meera', name: 'Meera' }] }
    const { flow } = await opened({ seeCircleChildren: list(KUTTIMA, theirs) })
    expect(flow.now()).toMatchObject({
      data: {
        children: [
          { id: 'k', isMine: true, isKnownHere: true },
          { id: 'b', isMine: false, isKnownHere: true },
        ],
      },
    })
    const { flow: hidden } = await opened()
    expect(hidden.now()).toMatchObject({ data: { children: [{ id: 'k', isMine: true, isKnownHere: false }] } })
    const { flow: without } = await opened({ seeCircle: yes({ ...FAMILY, withoutChildren: true }) })
    expect(without.now()).toMatchObject({ data: { children: [] } })
  })

  it('can name their own child once every parent has said yes to this circle', async () => {
    const { flow, asked, answers } = await opened({ allowChild: done })
    expect(await flow.allowChild('k' as never)).toBe(false)
    expect(asked).toContainEqual({ name: 'allowChild', input: { circleId: 'family', childId: 'k' } })
    // The other parent hasn't.
    expect(flow.now()).toMatchObject({ data: { trouble: 'child_not_allowed', doing: 'nothing' } })
    answers.seeCircleChildren = list(KUTTIMA)
    expect(await flow.allowChild('k' as never)).toBe(true)
    expect(flow.now()).toMatchObject({ data: { trouble: null, children: [{ id: 'k', isKnownHere: true }] } })
    answers.allowChild = no('circle_without_children')
    expect(await flow.allowChild('k' as never)).toBe(false)
    expect(flow.now()).toMatchObject({ data: { trouble: 'without_children' } })
  })

  it.each([
    ['circle_without_children', 'without_children'],
    ['child_not_allowed_here', 'child_not_allowed'],
    ['offline', 'offline'],
  ])('says why it was not kept: %s', async (error, trouble) => {
    const { flow } = await opened({ setMyTag: no(error) })
    expect(await flow.agree()).toBe(false)
    expect(flow.now()).toMatchObject({ data: { trouble, doing: 'nothing' } })
  })

  it('goes along with an invitation', async () => {
    const backend = scripted({ seeCircle: yes(FAMILY), invite: yes({ linkUrl: 'https://x.test' }) })
    const flow = createInvite({ call: backend.call, circleId: 'family' as never })
    await flow.open()
    const tag = { of: null, what: 'grandfather' } as const
    await flow.invite({ name: 'Raman', callName: 'Appa', language: 'ta-IN' }, tag)
    const who = { kind: 'new', name: 'Raman', callName: 'Appa', language: 'ta-IN', tag }
    expect(backend.asked.at(-1)).toEqual({ name: 'invite', input: { circleId: 'family', who } })
  })
})

it("a circle's page has the children who are there with their parents", async () => {
  const backend = scripted({
    ...{ seeProfile: yes({ id: 'arjun' }), seeCircle: yes(FAMILY), seeCircleTimeline: list(), seeNews: list() },
    seeCircleChildren: list(KUTTIMA),
  })
  const flow = createCircle({ call: backend.call, circleId: 'family' as never, everyMs: 60_000 })
  await flow.open()
  expect(flow.now()).toMatchObject({ show: 'ready', data: { children: [KUTTIMA] } })
  flow.close()
})

it('home says that somebody asks them to look after a child, and is there without that too', async () => {
  const people = { seeProfile: yes({ id: 'arjun' }), seeCircles: list(FAMILY), seeNews: list(), seeEnvelopes: list() }
  const request = { childId: 'k', name: 'Kuttima', askedBy: { personId: 'meera', name: 'Meera' }, circles: [] }
  const asked = await loadHome(scripted({ ...people, seeParentRequests: list(request) }).call)
  expect(asked).toMatchObject({ ok: true, data: { parentRequests: [request] } })
  expect(await loadHome(scripted(people).call)).toMatchObject({ ok: true, data: { parentRequests: [] } })
})
