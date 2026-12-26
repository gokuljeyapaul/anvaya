import { beforeEach, expect, it } from 'vitest'
import { minutesUntil, seeChanges } from '../support/calm'
import { startsLocally, watchTerminal } from '../support/local'
import { arjunStartsACircle, must } from '../support/people'
import { seePostSharing, writes } from '../support/timelines'

const SLOW = 60_000
const IN_MEMORY = { DATABASE: 'memory', FILES: 'memory' }
const start = startsLocally()
beforeEach(() => {
  watchTerminal()
})

it.each([
  [{}, 10, 5],
  [{ SHARE_WAIT_MINUTES: '2', ASK_AGAIN_SECONDS: '30' }, 2, 30],
])(
  'how long things wait, and how often a screen asks, can be set where the backend starts: %o',
  async (chosen, minutes, seconds) => {
    const { arjun, circle } = await arjunStartsACircle(await start({ ...IN_MEMORY, ...chosen }))
    const { opensAt } = must(await seePostSharing(arjun, await writes(arjun, 'My diary'), circle))
    expect(minutesUntil(opensAt ?? '')).toBeGreaterThan(minutes - 0.5)
    expect(minutesUntil(opensAt ?? '')).toBeLessThanOrEqual(minutes + 0.1)
    expect(must(await seeChanges(arjun)).askAgainInSeconds).toBe(seconds)
  },
  SLOW,
)

it.each(
  ['SHARE_WAIT_MINUTES', 'ASK_AGAIN_SECONDS'].flatMap((one) => ['0', '-1', '1.5', 'ten'].map((wrong) => [one, wrong])),
)(
  'refuses to start with %s=%s, so the wait can’t be switched off by mistake',
  async (setting = '', wrong = '') => {
    await expect(start({ ...IN_MEMORY, [setting]: wrong })).rejects.toThrow(setting)
  },
  SLOW,
)
