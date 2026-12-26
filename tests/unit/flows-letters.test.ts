import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLettersOut } from '../../web/src/flows/letters-out'
import { no, scripted, yes } from '../support/flows'

const [arjun, appa, paati] = ['arjun', 'raman', 'kamala'].map((personId) => ({ personId, name: personId }))
const goes = (person: unknown, landsAt: string, status = 'on_its_way') => ({ person, status, landsAt })
const letter = (id: string, deliveries: unknown[] | null, from = arjun) => ({ id, from, deliveries })
const CIRCLES = yes({
  items: [
    { id: 'home', members: [{ id: 'raman', name: 'Raman', callName: 'Appa' }] },
    { id: 'all', members: [{ id: 'raman', name: 'Raman', callName: 'Appa' }, { id: 'kamala' }] },
  ],
  next: null,
})

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('letters somebody sent that are on their way', () => {
  function flowWith(answers: object) {
    const backend = scripted({ seeCircles: CIRCLES, ...answers })
    return { backend, flow: createLettersOut(backend.call) }
  }

  it('has only those, the first to land first, and whom each still travels to', async () => {
    const items = [
      letter('later', [goes(appa, '2027-03-01')]),
      letter('to me', null, appa),
      letter('there', [goes(appa, '2026-12-01', 'landed'), goes(paati, '2026-12-01', 'not_delivered')]),
      letter('half', [goes(appa, '2026-12-01', 'landed'), goes(paati, '2027-01-02')]),
      letter('waits', [goes(paati, '2027-01-01', 'waits_for_you')]),
    ]
    const { flow } = flowWith({ seeLetters: yes({ items, next: null }) })
    await flow.open()
    const now = flow.now()
    if (now.show !== 'ready') throw new Error(now.show)
    expect(now.data.letters.map((one) => one.letter.id)).toEqual(['waits', 'half', 'later'])
    expect(now.data.letters[1]?.travelsTo.map(({ person }) => person.personId)).toEqual(['kamala'])
    expect(now.data.members.map(({ id }) => id)).toEqual(['raman', 'kamala'])
    flow.close()
  })

  it('finds one that was sent long ago for a day far away', async () => {
    const { flow, backend } = flowWith({ seeLetters: yes({ items: [letter('a', [])], next: 'before a' }) })
    const opening = flow.open()
    backend.answers.seeLetters = yes({ items: [letter('b', [goes(appa, '2027-11-01')])], next: null })
    await opening
    expect(flow.now()).toMatchObject({ show: 'ready', data: { letters: [{ letter: { id: 'b' } }] } })
    expect(backend.asked.at(-1)?.input).toMatchObject({ before: 'before a' })
    flow.close()
  })

  it('says when it cannot look, rather than that there are none', async () => {
    const { flow } = flowWith({ seeLetters: no('offline') })
    await flow.open()
    expect(flow.now()).toEqual({ show: 'offline' })
    flow.close()
    expect(vi.getTimerCount()).toBe(0)
  })
})
