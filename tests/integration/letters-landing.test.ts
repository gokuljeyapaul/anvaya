import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { invitationFor, invite, leaveCircle, relativeIn, removeMember } from '../support/circles'
import { hoursPass } from '../support/events'
import {
  circleTimelineOf,
  goingTo,
  has,
  letterWorld,
  seeEnvelopes,
  seeLetter,
  seeLetters,
  takeBack,
  timelineOf,
  twoWriters,
  withAppa,
  writeTo,
  writeToAll,
} from '../support/letters'
import type { LetterWorld, Writers } from '../support/letters'
import { must } from '../support/people'
import { createPost, everyPage, joins, seeTimeline } from '../support/timelines'
import { accepts } from '../support/invitations'

const TEXT = 'The jackfruit tree fell'
const NOTHING = { letters: [], coming: 0 }
let world: LetterWorld
let family: Writers

beforeEach(async () => {
  // Posts are dated by the database, so here the clock starts with it.
  world = await letterWorld()
  family = await twoWriters(world)
})
afterEach(() => {
  expect(world.problems).toEqual([])
})
const tomorrow = () => ({ at: world.clock.in({ days: 1 }) })
const emailsTo = (name: string) => world.email.sent.filter(({ to }) => to === `${name.toLowerCase()}@example.com`)

describe('landing', () => {
  it('needs no worker: after a week asleep, it is there, dated when it should have come', async () => {
    const { arjun, meera, circle } = family
    const { at } = tomorrow()
    const { id } = must(await writeTo(arjun.call, circle, meera, TEXT, { at }))
    world.clock.pass({ days: 7 })
    world.restart()
    expect(await has(meera.call)).toEqual({ letters: [TEXT], coming: 0 })
    expect((await timelineOf(meera.call)).items).toMatchObject([{ id, arrivedAt: at }])
    expect(await goingTo(arjun.call, id)).toEqual({ Meera: 'landed' })
  })

  it('tells each person once by email, however often a worker runs, and quotes nothing', async () => {
    const { arjun, meera, circle } = family
    await relativeIn(world, circle, 'Kavya')
    must(await writeTo(arjun.call, circle, meera, TEXT, tomorrow()))
    must(await writeToAll(arjun.call, circle, `${TEXT} too`, tomorrow()))
    await world.tick()
    expect(world.email.sent).toEqual([])

    world.clock.pass({ days: 7 })
    await world.tick()
    world.restart()
    for (let time = 0; time < 3; time += 1) await world.tick()
    expect(emailsTo('Meera')).toHaveLength(2)
    expect(emailsTo('Kavya')).toHaveLength(1)
    expect(world.email.sent).toHaveLength(3)
    for (const { subject, text } of world.email.sent) {
      expect(`${subject} ${text}`).toContain('Arjun')
      expect(`${subject} ${text}`).not.toContain('jackfruit')
    }
  })

  it('tells everybody whose letter came, however many came at once', async () => {
    const { arjun, meera, circle } = family
    await world.db.query(
      `with sent as (insert into letter (from_id, circle_id, to_everyone, text, sent_at)
                     select $1, $2, false, 'One of many', $4 from generate_series(1, 230) returning id),
            looked as (insert into safety_check (letter_id, content, status, opened_at) select id, '', 'fine', now() from sent)
       insert into letter_delivery (letter_id, person_id, lands_at, lands_on) select id, $3, $4, $4 from sent`,
      [arjun.id, circle.id, meera.id, world.clock.now().toISOString()],
    )
    await world.tickAlone()
    expect((await world.db.query('select 1 from letter_delivery where told_at is null')).rows).toEqual([])
  })

  it('stays with its reader, who was told of it, also on a server whose clock is behind', async () => {
    const { arjun, meera, circle } = family
    const { id } = must(await writeTo(arjun.call, circle, meera, TEXT, tomorrow()))
    const before = world.clock.now().toISOString()
    world.clock.pass({ days: 1 })
    await world.tick()
    world.clock.set(before)
    expect(await has(meera.call)).toEqual({ letters: [TEXT], coming: 0 })
    expect(await goingTo(arjun.call, id)).toEqual({ Meera: 'landed' })
    expect(await takeBack(arjun.call, id)).toEqual({ ok: false, error: 'letter_landed' })
  })

  it('sends the email later when it could not be sent, once', async () => {
    const { arjun, meera, circle } = family
    must(await writeTo(arjun.call, circle, meera, TEXT, tomorrow()))
    world.clock.pass({ days: 1 })
    world.email.broken = true
    await world.tick()
    expect(await has(meera.call)).toEqual({ letters: [TEXT], coming: 0 })
    expect(world.problems.map(String).join()).not.toMatch(/jackfruit|meera/iu)
    world.problems.length = 0

    world.email.broken = false
    for (let time = 0; time < 3; time += 1) {
      world.clock.pass({ hours: 2 })
      await hoursPass(world.db, 2, ['event', 'job'])
      await world.tick()
    }
    expect(emailsTo('Meera')).toHaveLength(1)
  })

  it('sends no email to someone who has never signed in', async () => {
    const other = await letterWorld()
    const { arjun, circle, appa } = await withAppa(other)
    must(await writeTo(arjun, circle, appa, TEXT, { at: other.clock.in({ hours: 1 }) }))
    other.clock.pass({ days: 1 })
    await other.tick()
    expect(other.email.sent).toEqual([])
    expect(other.problems).toEqual([])
  })

  it('while somebody turns the pages: nothing is missed or repeated', async () => {
    const { arjun, meera, circle } = family
    const words = Array.from({ length: 7 }, (_, i) => `Post ${String(i)}`)
    for (const text of words) must(await createPost(arjun.call, { text, circleIds: [circle.id] }))
    const early = must(await writeTo(arjun.call, circle, meera, 'Early', { at: world.clock.in({ minutes: 1 }) }))
    const late = must(await writeTo(arjun.call, circle, meera, 'Late', { at: world.clock.in({ minutes: 3 }) }))
    world.clock.pass({ minutes: 2 })

    const landing = () => {
      world.clock.pass({ minutes: 1 })
      return Promise.resolve()
    }
    const pages = await everyPage((paging) => seeTimeline(meera.call, paging), { limit: 2 }, landing)
    const seen = pages.flatMap(({ items }) => items.map(({ id, post }) => post?.text ?? id))
    expect(seen).toEqual([early.id, ...words.toReversed()])
    const fresh = await timelineOf(meera.call, { limit: 2 })
    expect(fresh.items.map(({ id }) => id)).toEqual([late.id, early.id])
    expect(must(await seeEnvelopes(meera.call)).items).toEqual([])
  })

  it('puts letters in order, a page at a time', async () => {
    const { arjun, meera, circle } = family
    const words = ['a', 'b', 'c', 'd', 'e']
    // All at the same moment, so only a steady tie-break keeps them apart.
    const { at } = tomorrow()
    for (const text of words) must(await writeTo(arjun.call, circle, meera, text, { at }))
    world.clock.pass({ days: 1 })
    const found: (string | null)[] = []
    let before: string | undefined
    for (let page = 0; page < 5; page += 1) {
      const { items, next } = must(await seeLetters(meera.call, { limit: 2, ...(before ? { before } : {}) }))
      found.push(...items.map(({ text }) => text))
      if (next === null) break
      before = next
    }
    expect(found.toSorted()).toEqual(words)
    expect((await seeLetters(meera.call, { before: 'made-up' })).ok).toBe(false)
  })
})

describe('when somebody goes before it lands', () => {
  const goes: Record<string, (family: Writers) => Promise<unknown>> = {
    'the reader leaves': ({ meera, circle }) => leaveCircle(meera.call, circle),
    'the reader is removed': ({ arjun, meera, circle }) => removeMember(arjun.call, circle, meera.id),
    'the reader leaves and comes back': async ({ arjun, meera, circle }) => {
      must(await leaveCircle(meera.call, circle))
      must(await invite(arjun.call, circle, 'Meera'))
      return accepts(meera.call, await invitationFor(world, 'Meera'))
    },
  }

  it.each(Object.entries(goes))('it is not delivered, and its sender can see that: %s', async (_how, go) => {
    const { arjun, meera, circle } = family
    const { id } = must(await writeTo(arjun.call, circle, meera, TEXT, tomorrow()))
    must((await go(family)) as Awaited<ReturnType<typeof leaveCircle>>)
    const emails = world.email.sent.length
    expect(await has(meera.call)).toEqual(NOTHING)
    expect(await goingTo(arjun.call, id)).toEqual({ Meera: 'not_delivered' })

    world.clock.pass({ days: 7 })
    await world.tick()
    expect(await has(meera.call)).toEqual(NOTHING)
    expect((await timelineOf(meera.call)).items).toEqual([])
    expect(await goingTo(arjun.call, id)).toEqual({ Meera: 'not_delivered' })
    expect(must(await seeLetter(arjun.call, id)).text).toBe(TEXT)
    expect(world.email.sent).toHaveLength(emails)
    // Nobody ever had it, so its writer may still take it back.
    must(await takeBack(arjun.call, id))
  })

  it('its sender leaving stops it for everyone', async () => {
    const { arjun, meera, circle } = family
    const kavya = await relativeIn(world, circle, 'Kavya')
    const one = must(await writeTo(kavya.call, circle, meera, TEXT, tomorrow()))
    const all = must(await writeToAll(kavya.call, circle, TEXT, tomorrow()))
    must(await leaveCircle(kavya.call, circle))
    world.clock.pass({ days: 2 })
    await world.tick()
    expect(await goingTo(kavya.call, one.id)).toEqual({ Meera: 'not_delivered' })
    expect(await goingTo(kavya.call, all.id)).toEqual({ Arjun: 'not_delivered', Meera: 'not_delivered' })
    for (const { call } of [arjun, meera]) expect(await has(call)).toEqual(NOTHING)
    expect(world.email.sent).toEqual([])
  })

  it('leaving another circle changes nothing', async () => {
    const { arjun, meera, circle } = family
    const cousins = must(await arjun.call('startCircle', { name: 'Cousins' }))
    await joins(world, cousins, meera)
    must(await writeTo(arjun.call, circle, meera, TEXT, tomorrow()))
    must(await leaveCircle(meera.call, cousins))
    world.clock.pass({ days: 1 })
    expect(await has(meera.call)).toEqual({ letters: [TEXT], coming: 0 })
  })

  it('a letter to everyone reaches those who were there both when it was sent and when it landed', async () => {
    const { arjun, meera, circle } = family
    const kavya = await relativeIn(world, circle, 'Kavya')
    const { id } = must(await writeToAll(arjun.call, circle, TEXT, tomorrow()))
    must(await leaveCircle(kavya.call, circle))
    const diya = await relativeIn(world, circle, 'Diya')
    expect(await has(diya.call)).toEqual(NOTHING)
    world.clock.pass({ days: 1 })
    await world.tick()
    expect(await has(meera.call)).toEqual({ letters: [TEXT], coming: 0 })
    for (const { call } of [kavya, diya]) expect(await has(call)).toEqual(NOTHING)
    expect((await circleTimelineOf(diya.call, circle)).items).toEqual([])
    expect(await goingTo(arjun.call, id)).toEqual({ Meera: 'landed', Kavya: 'not_delivered' })
  })
})

describe('when somebody goes after it has landed', () => {
  // No worker has to notice first.
  it('a letter to one person stays with both, because it was already in their hands', async () => {
    const { arjun, meera, circle } = family
    const { id } = must(await writeTo(arjun.call, circle, meera, TEXT, tomorrow()))
    world.clock.pass({ days: 1 })
    must(await leaveCircle(meera.call, circle))
    await world.tick()
    expect(await has(meera.call)).toEqual({ letters: [TEXT], coming: 0 })
    expect(await goingTo(arjun.call, id)).toEqual({ Meera: 'landed' })
  })

  it('a letter to everyone stays with the circle, so who leaves loses it', async () => {
    const { arjun, meera, circle } = family
    const { id } = must(await writeToAll(arjun.call, circle, TEXT, tomorrow()))
    world.clock.pass({ days: 1 })
    must(await leaveCircle(meera.call, circle))
    expect(await has(meera.call)).toEqual(NOTHING)
    expect((await seeLetter(meera.call, id)).ok).toBe(false)
    expect((await timelineOf(meera.call)).items).toEqual([])
    expect(await goingTo(arjun.call, id)).toEqual({ Meera: 'landed' })
  })
})
