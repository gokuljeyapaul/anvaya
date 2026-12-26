import { expect, it, vi } from 'vitest'
import { TEXTS } from '../support/safety-rules'
import type { Text } from '../support/safety-rules'
import { ALL_STEPS, numbersFrom, stage, walks } from '../support/safety-walk'
import type { Step } from '../support/safety-walk'

vi.setConfig({ testTimeout: 560_000, hookTimeout: 60_000 })

/** A few each time. By hand, `WALKS=600 WALK_SEED=77` walks longer and elsewhere. */
const SEED = Number(process.env.WALK_SEED ?? 23)
const WALKS = Number(process.env.WALKS ?? 12)

const reports = { do: 'reports', who: 'meera', as: 'child_sexual' } as const
const says = (text: Text) => ({ do: 'says', text }) as const
/** Chance hardly gets there: words that an admin let through, disputed while newer ones wait. */
it.each(['open', 'closed'] as const)('an answer of %s to the newer of two cases', async (answer) => {
  const steps: Step[] = [reports, { do: 'admin', says: 'open' }, says('suspected'), says('plain'), { do: 'disputes' }]
  expect(await walks(await stage(), [...steps, { do: 'admin', says: answer }], 'plain')).toBeNull()
})

it('whatever people do one after another, only an admin opens what waits for one, and nothing stays closed for no reason', async () => {
  const next = numbersFrom(SEED)
  const oneOf = <T>(all: readonly T[]): T => {
    const one = all[Math.floor(next() * all.length)]
    if (one === undefined) throw new Error('Nothing to choose from')
    return one
  }
  let on = await stage()
  const wrong: string[] = []
  for (let walk = 0; walk < WALKS; walk += 1) {
    // Before anybody has shared as many files as one may.
    if (walk % 150 === 149) on = await stage()
    const steps = Array.from({ length: 9 }, () => oneOf(ALL_STEPS))
    const found = await walks(on, steps, oneOf(Object.keys(TEXTS) as Text[]), next() < 0.3)
    if (found) wrong.push(found)
  }
  expect(wrong).toEqual([])
})
