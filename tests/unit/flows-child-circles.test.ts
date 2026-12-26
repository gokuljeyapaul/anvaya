import { describe, expect, it } from 'vitest'
import { createChildCircles } from '../../web/src/flows/child-circles'
import { createParentRequests } from '../../web/src/flows/parent-requests'
import { no, scripted, yes } from '../support/flows'

const list = (...items: unknown[]) => yes({ items, next: null })
const done = yes({ done: true })
const MEERA = { personId: 'meera', name: 'Meera' }
const ARJUN = { personId: 'arjun', name: 'Arjun' }
/** As Meera calls him. */
const KANNA = { ...ARJUN, name: 'Kanna' }
const member = (id: string, more = {}) => ({ id, name: id, callName: null, joined: true, role: 'member', ...more })
const circle = (id: string, members: object[], withoutChildren = false) => ({
  ...{ id, name: `The ${id}`, withoutChildren, members },
})
const family = circle('family', [
  member('meera'),
  member('arjun', { callName: 'Kanna' }),
  member('appa', { joined: false }),
])
const office = circle('office', [member('meera'), member('boss')], true)
const cousins = circle('cousins', [member('meera'), member('suresh'), member('arjun')])
const said = (circleId: string, more: object) => ({
  ...{ circleId, name: `The ${circleId}`, isAllowed: false, saidYes: true, waitsFor: [], ...more },
})
const both = list({ ...MEERA, hasAgreed: true }, { ...ARJUN, hasAgreed: true })

const looksAt = async (answers: object = {}) => {
  const backend = scripted({
    ...{ seeProfile: yes({ id: 'meera', name: 'Meera' }), seeCircles: list(family, office, cousins) },
    ...{ seeChild: yes({ id: 'k', name: 'Kuttima' }), seeChildCircles: list() },
    ...{ seeParents: list({ ...MEERA, hasAgreed: true }), ...answers },
  })
  const flow = createChildCircles(backend.call, 'k' as never)
  await flow.open()
  return { ...backend, flow }
}

describe('where a child is allowed', () => {
  it('is nowhere at first, and never where a circle is without children', async () => {
    const { flow } = await looksAt()
    expect(flow.now()).toMatchObject({
      show: 'ready',
      data: {
        places: [
          { circleId: 'family', is: 'out', amIn: true },
          { circleId: 'office', is: 'without_children', amIn: true },
          { circleId: 'cousins', is: 'out', amIn: true },
        ],
      },
    })
  })

  it('says whose yes is missing, also for a circle that only the other parent is in', async () => {
    const { flow } = await looksAt({
      seeChildCircles: list(
        said('family', { isAllowed: true }),
        said('cousins', { waitsFor: [ARJUN] }),
        said('chess', { saidYes: false, waitsFor: [MEERA] }),
      ),
      seeParents: both,
    })
    expect(flow.now()).toMatchObject({
      data: {
        places: [
          { circleId: 'family', is: 'allowed', waitsFor: [], amIn: true },
          { circleId: 'cousins', is: 'waits_for_other', waitsFor: [KANNA], amIn: true },
          { circleId: 'chess', name: 'The chess', is: 'waits_for_me', waitsFor: [], amIn: false },
          { circleId: 'office', is: 'without_children' },
        ],
        other: { ...KANNA, hasAgreed: true },
      },
    })
  })

  it('changes with one tap, and is looked at anew', async () => {
    const { flow, asked, answers } = await looksAt({ allowChild: done, keepChildOut: done })
    answers.seeChildCircles = list(said('family', { isAllowed: true }))
    expect(await flow.allow('family' as never)).toBe(true)
    expect(asked).toContainEqual({ name: 'allowChild', input: { childId: 'k', circleId: 'family' } })
    expect(flow.now()).toMatchObject({ data: { places: [{ is: 'allowed' }, {}, {}], isWorking: false, trouble: null } })
    answers.seeChildCircles = list()
    expect(await flow.keepOut('family' as never)).toBe(true)
    expect(asked).toContainEqual({ name: 'keepChildOut', input: { childId: 'k', circleId: 'family' } })
    expect(flow.now()).toMatchObject({ data: { places: [{ is: 'out' }, {}, {}] } })
  })

  it.each([
    ['circle_without_children', 'without_children'],
    ['offline', 'offline'],
    ['not_found', 'not_found'],
  ])('says why nothing changed: %s', async (error, trouble) => {
    const { flow } = await looksAt({ allowChild: no(error) })
    expect(await flow.allow('family' as never)).toBe(false)
    expect(flow.now()).toMatchObject({ show: 'ready', data: { trouble, isWorking: false } })
  })
})

describe('the other parent', () => {
  it('can be anybody with an account in a circle of theirs, each once', async () => {
    const { flow, asked } = await looksAt({ askParent: done })
    expect(flow.now()).toMatchObject({
      data: {
        other: null,
        mayAsk: [
          { personId: 'arjun', name: 'Kanna' },
          { personId: 'boss', name: 'boss' },
          { personId: 'suresh', name: 'suresh' },
        ],
      },
    })
    await flow.askParent('arjun' as never)
    expect(asked).toContainEqual({ name: 'askParent', input: { childId: 'k', personId: 'arjun' } })
  })

  it('is asked until they answer, and nobody else is meanwhile', async () => {
    const { flow, asked } = await looksAt({
      seeParents: list({ ...MEERA, hasAgreed: true }, { ...ARJUN, hasAgreed: false }),
      takeBackAsking: done,
    })
    expect(flow.now()).toMatchObject({ data: { other: { ...KANNA, hasAgreed: false }, mayAsk: [] } })
    await flow.takeBackAsking()
    expect(asked).toContainEqual({ name: 'takeBackAsking', input: { childId: 'k', personId: 'arjun' } })
  })

  it('makes it possible to step back, and then the page is over', async () => {
    const { flow, answers } = await looksAt({ seeParents: both, stepBack: done })
    answers.seeChild = no('not_found')
    await flow.stepBack()
    expect(flow.now()).toEqual({ show: 'stepped_back', name: 'Kuttima' })
    const alone = await looksAt({ stepBack: no('last_parent') })
    await alone.flow.stepBack()
    expect(alone.flow.now()).toMatchObject({ data: { trouble: 'last_parent' } })
  })
})

describe('being asked to look after a child', () => {
  const request = {
    ...{ childId: 'k', name: 'Kuttima', askedBy: MEERA },
    circles: [{ circleId: 'family', name: 'The family', isClosed: false }],
  }
  const isAsked = async (answers: object = {}) => {
    const backend = scripted({ seeParentRequests: list(request), ...answers })
    const flow = createParentRequests(backend.call)
    await flow.open()
    return { ...backend, flow }
  }

  it('says who asks, and sends only the circles that were switched on', async () => {
    const { flow, asked, answers } = await isAsked({ becomeParent: done })
    expect(flow.now()).toMatchObject({ show: 'ready', data: { requests: [request], did: null } })
    answers.seeParentRequests = list()
    expect(await flow.agree('k' as never, { isGuardian: true, circleIds: ['family' as never] })).toBe(true)
    const input = { childId: 'k', iAmTheirGuardian: true, circleIds: ['family'] }
    expect(asked).toContainEqual({ name: 'becomeParent', input })
    expect(flow.now()).toMatchObject({ data: { requests: [], did: { is: 'agreed', childId: 'k', name: 'Kuttima' } } })
  })

  it('needs their word that they are the parent', async () => {
    const { flow, times } = await isAsked({ becomeParent: done })
    expect(await flow.agree('k' as never, { isGuardian: false, circleIds: [] })).toBe(false)
    expect(flow.now()).toMatchObject({ data: { trouble: 'guardian' } })
    expect(times('becomeParent')).toBe(0)
  })

  it('can be answered with no', async () => {
    const { flow, asked, answers } = await isAsked({ stepBack: done })
    answers.seeParentRequests = list()
    await flow.refuse('k' as never)
    expect(asked).toContainEqual({ name: 'stepBack', input: { childId: 'k' } })
    expect(flow.now()).toMatchObject({ data: { requests: [], did: { is: 'refused' } } })
  })

  it.each([
    ['not_found', 'look_again'],
    ['children_full', 'full'],
    ['offline', 'offline'],
  ])('says why the yes did not work: %s', async (error, trouble) => {
    const { flow } = await isAsked({ becomeParent: no(error) })
    expect(await flow.agree('k' as never, { isGuardian: true, circleIds: [] })).toBe(false)
    expect(flow.now()).toMatchObject({ data: { trouble, isWorking: false, did: null } })
  })
})
