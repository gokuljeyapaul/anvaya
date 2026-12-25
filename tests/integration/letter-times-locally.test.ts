import { beforeEach, expect, it } from 'vitest'
import { setMemberCity } from '../support/circles'
import { CHENNAI, livesIn, writeTo } from '../support/letters'
import { startsLocally, watchTerminal } from '../support/local'
import { appaIn, arjunStartsACircle, must } from '../support/people'

const SLOW = 30_000
const IN_MEMORY = { DATABASE: 'memory', FILES: 'memory' }
const SINGAPORE = { city: { name: 'Singapore', country: 'SG' }, timeZone: 'Asia/Singapore' }
const start = startsLocally()
beforeEach(() => {
  watchTerminal()
})

/** From Chennai to Singapore it is about 2,900 km. */
it.each([
  [{}, 3],
  [{ LETTER_KM_A_DAY: '1000' }, 4],
  [{ LETTER_KM_A_DAY: '100' }, 10],
  [{ LETTER_KM_A_DAY: '100', LETTER_DAYS_MAX: '12' }, 12],
  [{ LETTER_DAYS_MAX: '2' }, 2],
])(
  'how long the post takes can be set where the backend starts: %o is %i days',
  async (chosen, days) => {
    const local = await start({ ...IN_MEMORY, ...chosen })
    const { arjun, circle } = await arjunStartsACircle(local)
    const appa = { id: appaIn(circle) }
    await livesIn(arjun, 'Arjun', CHENNAI)
    must(await setMemberCity(arjun, circle, appa.id, SINGAPORE))
    const { sentAt, deliveries } = must(await writeTo(arjun, circle, appa, 'By post', 'post'))
    const sentOn = new Date(sentAt).toLocaleDateString('en-CA', { timeZone: SINGAPORE.timeZone })
    const day = 24 * 60 * 60_000
    expect((Date.parse(deliveries?.[0]?.landsOn ?? '') - Date.parse(sentOn)) / day).toBe(days)
  },
  SLOW,
)

it.each(
  ['LETTER_KM_A_DAY', 'LETTER_DAYS_MAX'].flatMap((setting) => ['0', '-1', '1.5', 'three'].map((one) => [setting, one])),
)(
  'refuses to start with %s=%s',
  async (setting = '', wrong = '') => {
    await expect(start({ ...IN_MEMORY, [setting]: wrong })).rejects.toThrow(setting)
  },
  SLOW,
)
