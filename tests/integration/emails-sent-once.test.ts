import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { invite, newPerson, PASSWORD } from '../support/circles'
import { closeCircle } from '../support/closing'
import { eventsIn, hoursPass, repeatEvents, watchEvents } from '../support/events'
import { asPrinted, daysPassIn, everything } from '../support/housekeeping'
import { writeTo } from '../support/letters'
import { arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { createStandInResend, refusal, sendsWithResend } from '../support/resend'
import type { StandInResend } from '../support/resend'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { joins } from '../support/invitations'

vi.setConfig({ testTimeout: 30_000 })

describe('an email', () => {
  let world: World
  let resend: StandInResend
  let arjun: Call
  let circle: Circle

  beforeEach(async () => {
    resend = createStandInResend()
    world = await createWorld({ email: await sendsWithResend(resend) })
    ;({ arjun, circle } = await arjunStartsACircle(world))
    await watchEvents(world.db)
  })

  /** As if this many hours had passed, a catch-up in each. */
  async function hours(many: number): Promise<void> {
    for (let hour = 0; hour < many; hour += 1) {
      await hoursPass(world.db, 1, ['event'])
      await world.tick()
    }
  }
  const tokenIn = (text = '') => /\/join#([\w-]+)/.exec(text)?.[1] ?? ''

  it('holds nobody up, and is the very same one when it is tried again', async () => {
    let isBusy: () => void = () => undefined
    resend.answer = () =>
      new Promise(
        (resolve) =>
          (isBusy = () => {
            resolve(refusal(503, 'service_unavailable')())
          }),
      )
    // Answered while Resend is still thinking.
    must(await invite(arjun, circle, 'Meera'))
    await expect.poll(() => resend.asked.length).toBe(1)
    isBusy()
    await world.settle()
    expect(resend.delivered).toEqual([])
    resend.answer = null
    // A new release in between must know the same link.
    world.restart()
    await hours(2)
    expect(resend.delivered).toHaveLength(1)
    const [first, ...others] = resend.asked
    expect(others.length).toBeGreaterThan(0)
    for (const other of others) expect(other).toEqual(first)
    must(await joins(world.browser(), tokenIn(resend.delivered[0]?.text), { password: PASSWORD }))
  })

  it('arrives once, even when the answer was lost or the same thing is handled twice', async () => {
    resend.losesAnswers = true
    must(await invite(arjun, circle, 'Meera'))
    await world.settle()
    resend.losesAnswers = false
    await hours(2)
    await repeatEvents(world.db)
    await hours(2)
    expect(resend.asked.length).toBeGreaterThan(1)
    expect(resend.delivered).toHaveLength(1)
  })

  it('waits in the database as ids only, and its link is nowhere to be read', async () => {
    resend.answer = refusal(503, 'service_unavailable')
    must(await invite(arjun, circle, 'Meera'))
    await world.settle()
    const events = await eventsIn(world.db)
    expect(events.length).toBeGreaterThan(0)
    const token = tokenIn(resend.asked[0]?.mail.text)
    expect(token.length).toBeGreaterThanOrEqual(32)
    for (const word of ['Meera', 'example.com', 'Arjun', circle.name, token]) {
      expect(JSON.stringify(events).toLowerCase()).not.toContain(word.toLowerCase())
    }
    expect(JSON.stringify(await everything(world))).not.toContain(token)
  })

  it('has a link that nobody can work out without our secret', async () => {
    must(await invite(arjun, circle, 'Meera'))
    await world.settle()
    const { rows } = await world.db.query<{ id: string }>('select id from invitation')
    const linkSecret = Buffer.alloc(32, 'jasmine').toString('base64')
    const other = await createWorld({
      db: world.db,
      signIn: world.signIn,
      linkSecret,
      email: await sendsWithResend(resend),
    })
    await repeatEvents(world.db)
    await other.tick()
    // With another secret the link comes out differently. So it isn't the one that was kept, and nothing is sent.
    expect(resend.asked).toHaveLength(1)
    const token = tokenIn(resend.asked[0]?.mail.text)
    for (const { id } of rows) {
      expect(token).not.toContain(id)
      // Nor is it only a fingerprint of the id, which anybody could make.
      for (const text of [id, `invitation/${id}`, `invited/${id}`]) {
        expect(token).not.toBe(createHash('sha256').update(text).digest('hex'))
      }
    }
  })

  it('to an address that can’t be is tried once, and the report names nobody', async () => {
    resend.answer = refusal(422, 'validation_error')
    must(await invite(arjun, circle, 'Meera'))
    await world.settle()
    await hours(4)
    expect(resend.asked).toHaveLength(1)
    expect(world.problems.length).toBeGreaterThan(0)
    const said = asPrinted(world.problems).toLowerCase()
    for (const word of ['meera', 'arjun', circle.name.toLowerCase(), tokenIn(resend.asked[0]?.mail.text)]) {
      expect(said).not.toContain(word)
    }
  })

  it('is not lost when the emails of the day are used up', async () => {
    resend.answer = refusal(429, 'daily_quota_exceeded')
    must(await invite(arjun, circle, 'Meera'))
    await world.settle()
    await hours(25)
    resend.answer = null
    await hours(25)
    expect(resend.delivered).toHaveLength(1)
  })

  it('is not sent once it is no use: replaced, too old, or the circle is gone', async () => {
    const late = refusal(429, 'daily_quota_exceeded')
    resend.answer = late
    must(await invite(arjun, circle, 'Meera'))
    must(await invite(arjun, circle, 'Meera'))
    await world.settle()
    resend.answer = null
    await hours(25)
    expect(resend.delivered).toHaveLength(1)

    resend.answer = late
    must(await invite(arjun, circle, 'Kamala'))
    await world.settle()
    await daysPassIn(world.db, 8)
    resend.answer = null
    await world.tick()
    await hours(2)
    expect(resend.delivered).toHaveLength(1)

    resend.answer = late
    must(await invite(arjun, circle, 'Ravi'))
    await world.settle()
    must(await closeCircle(arjun, circle, circle.name))
    resend.answer = null
    await hours(25)
    expect(resend.delivered).toHaveLength(1)
  })

  it('about something waiting, or a letter, is sent the same careful way', async () => {
    const meera = await newPerson(world, 'Meera')
    await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      circle.id,
      meera.id,
    ])
    resend.losesAnswers = true
    must(await ask(arjun, { circleId: circle.id, tellerId: meera.id, question: QUESTION, withoutJoining: false }))
    must(await writeTo(arjun, circle, meera, 'The mangoes came'))
    must(await writeTo(arjun, circle, meera, 'And the jackfruit'))
    await world.tick()
    await world.settle()
    expect(resend.delivered).toHaveLength(3)
    resend.losesAnswers = false
    await hours(2)
    expect(resend.delivered.map(({ to, subject }) => [to, subject]).toSorted()).toEqual([
      ['meera@example.com', 'A letter from Arjun has come'],
      ['meera@example.com', 'A letter from Arjun has come'],
      ['meera@example.com', 'Arjun left you something'],
    ])
    expect(resend.asked.length).toBeGreaterThanOrEqual(6)
  })
})
