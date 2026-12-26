import { expect, it } from 'vitest'
import { appaIn, arjunStartsACircle, ask, must } from '../support/people'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('small')

/** Somebody who writes a lot, to a father who needs his glasses. */
const QUESTION =
  'What trouble did I cause when I was small, and what did you say to Amma on the evening when everybody came home late? '.repeat(
    3,
  )

it('Appa sees what he has to press, and is told about the check before it, on small phones with large letters', async () => {
  const { origin, local, other: appa, told } = played()
  const { arjun, circle } = await arjunStartsACircle(local)
  const question = { kind: 'text', text: QUESTION } as const
  const asked = await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question, withoutJoining: true })
  const { linkUrl } = must(asked)

  for (const [width, height, letters] of [
    [390, 844, 16],
    [390, 844, 24],
    [360, 640, 16],
    [360, 640, 24],
  ] as const) {
    const phone = `${String(width)} by ${String(height)} with letters of ${String(letters)}`
    await appa.holds(width, height)
    await appa.open(`${origin}/nothing-here`)
    await appa.open(linkUrl)
    await appa.sees('answer.open')
    await appa.needsLetters(letters)
    expect(await appa.hasInSight('answer.open'), `${phone}: what he presses first`).toBe('all')
    expect(await appa.hasInSight('answer.what-is-checked'), `${phone}: the words about the check`).toBe('all')
    await told('Appa', `begins, ${phone}`)
    await appa.taps('answer.open')
    await appa.sees('answer.record')
    expect(await appa.hasInSight('answer.record'), `${phone}: the big button`).toBe('all')
    expect(await appa.hasInSight('answer.question'), `${phone}: the question`).not.toBe('nothing')
    await told('Appa', `reads the question, ${phone}`)
  }
}, 180_000)
