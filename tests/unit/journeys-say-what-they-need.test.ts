import { expect, it, vi } from 'vitest'
import { onlyWithItsNeeds } from '../journeys/support/place'
import type { Need, Place } from '../journeys/support/place'

const daysPass = vi.fn(() => Promise.resolve())
const breaks = vi.fn()
const emailsTo = vi.fn(() => Promise.resolve(['Hello']))
const all = { daysPass, minutesPass: daysPass, nightPasses: daysPass, emailsTo, planted: { breaks } }
const journeyWith = (...needs: Need[]) => onlyWithItsNeeds(all as unknown as Place, needs)

// At a real server nothing of this is possible. There, a journey that didn't say so would only go wrong.
it('a journey does only what it said it needs, also in memory, where all of it would work', async () => {
  const silent = journeyWith()
  expect(() => silent.daysPass(1)).toThrow("needs: ['time']")
  expect(() => silent.minutesPass(1)).toThrow("needs: ['time']")
  expect(() => silent.nightPasses()).toThrow("needs: ['time']")
  expect(() => silent.emailsTo('arjun@example.com')).toThrow("needs: ['emails']")
  expect(() => {
    journeyWith('time', 'emails').planted.breaks('hear')
  }).toThrow("needs: ['planted']")
  expect([daysPass, breaks, emailsTo].flatMap(({ mock }) => mock.calls)).toEqual([])

  await journeyWith('time').daysPass(8)
  journeyWith('planted').planted.breaks('hear')
  expect(await journeyWith('emails').emailsTo('arjun@example.com')).toEqual(['Hello'])
  expect(daysPass).toHaveBeenCalledWith(8)
  expect(breaks).toHaveBeenCalledWith('hear')
})
