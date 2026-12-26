import { describe, expect, it } from 'vitest'
import { createChild, createChildren } from '../../web/src/flows/children'
import { no, scripted, yes } from '../support/flows'

const me = yes({ id: 'meera', name: 'Meera', language: 'en-IN', joined: true })
const home = (id: string, role: string) => ({ id, name: `The ${id}`, members: [{ id: 'meera', role }] })
const list = (...items: unknown[]) => yes({ items, next: null })
const KUTTIMA = { id: 'k', circleId: 'family', name: 'Kuttima', ageBand: '4-6' }
const typed = { name: ' Kuttima ', ageBand: '4-6', circleId: 'family' as never, isGuardian: true } as const

const opened = async (answers: object = {}) => {
  const circles = list(home('family', 'core'), home('office', 'member'))
  const backend = scripted({ seeProfile: me, seeCircles: circles, seeChildren: list(), ...answers })
  const flow = createChildren(backend.call)
  await flow.open()
  return { ...backend, flow }
}

describe('the children somebody looks after', () => {
  it('can be made only in circles that they run', async () => {
    const { flow } = await opened({ seeChildren: list(KUTTIMA) })
    expect(flow.now()).toMatchObject({
      show: 'ready',
      data: { children: [KUTTIMA], homes: [{ id: 'family' }], doing: 'nothing', trouble: null },
    })
  })

  it('come with a nickname, an age and the word of the adult, and nothing else', async () => {
    const { flow, asked, answers } = await opened({ createChild: yes(KUTTIMA) })
    answers.seeChildren = list(KUTTIMA)
    expect(await flow.make(typed)).toBe('k')
    const input = { name: 'Kuttima', ageBand: '4-6', circleId: 'family', iAmTheirGuardian: true }
    expect(asked.find(({ name }) => name === 'createChild')).toEqual({ name: 'createChild', input })
    expect(flow.now()).toMatchObject({ data: { children: [KUTTIMA], doing: 'nothing' } })
  })

  it.each([
    [{ ...typed, isGuardian: false }, 'guardian'],
    [{ ...typed, name: ' ' }, 'name'],
  ])('ask nothing of the backend while something is missing', async (missing, trouble) => {
    const { flow, times } = await opened()
    expect(await flow.make(missing)).toBeNull()
    expect(flow.now()).toMatchObject({ data: { trouble } })
    expect(times('createChild')).toBe(0)
  })

  it.each([
    ['children_full', 'full'],
    ['not_found', 'not_found'],
    ['offline', 'offline'],
  ])('say why there is no new one: %s', async (error, trouble) => {
    const { flow } = await opened({ createChild: no(error) })
    expect(await flow.make(typed)).toBeNull()
    expect(flow.now()).toMatchObject({ data: { trouble, doing: 'nothing' } })
  })
})

describe('one child', () => {
  const looksAt = async (answers: object = {}) => {
    const backend = scripted({ seeChild: yes(KUTTIMA), ...answers })
    const flow = createChild(backend.call, 'k' as never)
    await flow.open()
    return { ...backend, flow }
  }

  it('gets another nickname or age', async () => {
    const { flow, asked, answers } = await looksAt({ updateChild: yes(KUTTIMA) })
    answers.seeChild = yes({ ...KUTTIMA, name: 'Ammu' })
    expect(await flow.change({ name: 'Ammu', ageBand: '7-9' })).toBe(true)
    expect(asked.at(-2)).toEqual({ name: 'updateChild', input: { childId: 'k', name: 'Ammu', ageBand: '7-9' } })
    expect(flow.now()).toMatchObject({ data: { child: { name: 'Ammu' }, doing: 'saved' } })
    expect(await flow.change({ name: '', ageBand: '7-9' })).toBe(false)
    expect(flow.now()).toMatchObject({ data: { trouble: 'name' } })
  })

  it('is removed, and that is not a page that was never there', async () => {
    const { flow, answers } = await looksAt({ removeChild: yes({ done: true }) })
    answers.seeChild = no('not_found')
    await flow.remove()
    expect(flow.now()).toEqual({ show: 'removed', name: 'Kuttima' })
  })

  it('stays when it could not be removed', async () => {
    const { flow } = await looksAt({ removeChild: no('offline') })
    await flow.remove()
    expect(flow.now()).toMatchObject({ show: 'ready', data: { child: KUTTIMA, trouble: 'offline', doing: 'nothing' } })
  })
})
