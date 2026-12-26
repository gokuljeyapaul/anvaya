import { beforeEach, expect, it } from 'vitest'
import { invite, startAlone } from '../support/circles'
import { startsLocally, watchTerminal } from '../support/local'
import { arjunStartsACircle } from '../support/people'

const SLOW = 30_000
const IN_MEMORY = { DATABASE: 'memory', FILES: 'memory' }
const start = startsLocally()
beforeEach(() => {
  watchTerminal()
})

it(
  'the limits can be set where the backend starts',
  async () => {
    const local = await start({ ...IN_MEMORY, CIRCLE_PEOPLE_MAX: '2', CIRCLE_CORE_MAX: '1' })
    const { arjun, circle } = await arjunStartsACircle(local)
    expect(await invite(arjun, circle, 'Kamala')).toEqual({ ok: false, error: 'circle_full' })
  },
  SLOW,
)

it(
  'how many circles one person can be in can be set there too',
  async () => {
    const local = await start({ ...IN_MEMORY, CIRCLES_PER_PERSON_MAX: '1' })
    const { arjun } = await arjunStartsACircle(local)
    expect(await startAlone(arjun, 'Cousins')).toEqual({ ok: false, error: 'too_many_circles' })
  },
  SLOW,
)

it.each([
  ['CIRCLES_PER_PERSON_MAX', { CIRCLES_PER_PERSON_MAX: '0' }],
  ['CIRCLE_PEOPLE_MAX', { CIRCLE_PEOPLE_MAX: '0' }],
  ['CIRCLE_PEOPLE_MAX', { CIRCLE_PEOPLE_MAX: 'fifteen' }],
  ['CIRCLE_PEOPLE_MAX', { CIRCLE_PEOPLE_MAX: '7.5' }],
  ['CIRCLE_CORE_MAX', { CIRCLE_CORE_MAX: '0' }],
  ['CIRCLE_CORE_MAX', { CIRCLE_CORE_MAX: '-1' }],
  ['CIRCLE_CORE_MAX', { CIRCLE_CORE_MAX: '5 people' }],
  ['CIRCLE_CORE_MAX', { CIRCLE_PEOPLE_MAX: '4', CIRCLE_CORE_MAX: '5' }],
])(
  'refuses to start with a wrong %s: %o',
  async (setting, wrong) => {
    await expect(start({ ...IN_MEMORY, ...wrong })).rejects.toThrow(setting)
  },
  SLOW,
)
