import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newPerson, setRole } from '../support/circles'
import { goingTo, seeLetters, writeTo } from '../support/letters'
import { ask, must } from '../support/people'
import {
  block,
  found,
  NOT_FOUND,
  picturePost,
  postOf,
  report,
  safeFamily,
  seeBlocked,
  seeReports,
  takeBackReport,
  unblock,
} from '../support/safety'
import { seePost, seesIn, sharePost, writes } from '../support/timelines'
import type { Checked, SafeFamily } from '../support/safety'

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const checkOf = async (postId: string) => (must(await seePost(family.arjun.call, postId)) as Checked).check
const theyFind = () => found(family.meera.call, family.circle)

describe('reporting', () => {
  it('21.15 what somebody reports is hidden from them at once, until they take that back', async () => {
    const { arjun, meera, appa, circle } = family
    const id = await writes(arjun.call, 'About Meera', [circle])
    const { id: reportId, what } = must(await report(meera.call, postOf(id)))
    expect(what).toEqual(postOf(id))
    expect(await seesIn(meera.call, circle)).toEqual([])
    expect(await seePost(meera.call, id)).toEqual(NOT_FOUND)
    await family.world.settle()
    expect(await seesIn(appa.call, circle)).toHaveLength(1)

    expect(must(await seeReports(meera.call)).items).toHaveLength(1)
    must(await takeBackReport(meera.call, reportId))
    expect(await seesIn(meera.call, circle)).toHaveLength(1)
  })

  it('21.16 two people, or one with something serious, close it for everybody, and nobody is told by whom', async () => {
    const { world, arjun, meera, appa, circle } = family
    for (const category of ['child_sexual', 'intimate'] as const) {
      const { postId } = await picturePost(family, `the garden, ${category}`)
      must(await report(meera.call, postOf(postId), category))
      expect(await seePost(appa.call, postId), category).toEqual(NOT_FOUND)
      await world.settle()
      await world.tick()
      expect(await seePost(appa.call, postId), category).toEqual(NOT_FOUND)
    }
    const id = await writes(arjun.call, 'About both of them', [circle])
    const other = await writes(arjun.call, 'About one of them', [circle])
    await world.settle()
    for (const { call } of [meera, appa]) must(await report(call, postOf(id)))
    must(await report(meera.call, postOf(other)))
    await world.settle()
    expect(await checkOf(id)).toMatchObject({ status: 'held' })
    const seen = await found(arjun.call, circle)
    const { items } = must(await seeReports(meera.call))
    for (const secret of ['report', ...items.map((one) => one.id)]) expect(seen).not.toContain(secret)
    expect(must(await seePost(appa.call, other)).text).toBe('About one of them')

    const harmless = await writes(arjun.call, 'Nothing is wrong with this', [circle])
    must(await report(meera.call, postOf(harmless), 'intimate'))
    must(await report(meera.call, { kind: 'person', id: arjun.id }, 'intimate'))
    must(await report(meera.call, { kind: 'circle', id: circle.id }, 'intimate'))
    await world.settle()
    await world.tick()
    expect(must(await seePost(appa.call, harmless)).text).toBe('Nothing is wrong with this')
    expect(await seePost(meera.call, harmless)).toEqual(NOT_FOUND)
    const home = must(await appa.call('seeCircle', { circleId: circle.id }))
    expect([home.name, ...home.members.map(({ name }) => name)]).toEqual(
      expect.arrayContaining(['Raman family', 'Arjun']),
    )
  })

  it('21.17 reports are no weapon: only for what reached you, once each, and at most 10 a day', async () => {
    const { world, arjun, meera, appa, circle } = family
    const id = await writes(arjun.call, 'We sold the house', [circle])
    const mine = await writes(meera.call, 'Mine', [circle])
    const secret = await writes(arjun.call, 'Only for me')
    await world.settle()
    const stranger = await newPerson(world, 'Somebody')
    expect(await report(stranger.call, postOf(id))).toEqual(NOT_FOUND)
    for (const other of [mine, secret, crypto.randomUUID()]) {
      expect(await report(meera.call, postOf(other))).toEqual(NOT_FOUND)
    }
    const theirs = must(await report(meera.call, postOf(id)))
    expect(await takeBackReport(appa.call, theirs.id)).toEqual(NOT_FOUND)
    must(await takeBackReport(meera.call, theirs.id))
    // Reporting it, taking that back and reporting it again is still one person.
    for (let times = 0; times < 2; times += 1) {
      must(await takeBackReport(meera.call, must(await report(meera.call, postOf(id))).id))
    }
    must(await report(meera.call, postOf(id)))
    await world.settle()
    expect(await seePost(appa.call, id)).toMatchObject({ ok: true })

    for (let many = 4; many < 10; many += 1) {
      must(await report(meera.call, postOf(await writes(arjun.call, `News ${String(many)}`, [circle]))))
    }
    const last = await writes(arjun.call, 'One more', [circle])
    expect(await report(meera.call, postOf(last))).toMatchObject({ ok: false, error: 'too_many_tries' })
  })
})

describe('keeping away', () => {
  it('21.18 whoever is blocked reaches nobody directly, and never finds out', async () => {
    const { world, arjun, meera, appa, circle } = family
    const stranger = await newPerson(world, 'Somebody')
    expect(await block(meera.call, stranger)).toEqual(NOT_FOUND)
    await writes(arjun.call, 'From before', [circle])
    must(await block(meera.call, arjun))
    must(await block(meera.call, arjun))
    expect(must(await seeBlocked(meera.call)).items.map(({ personId }) => personId)).toEqual([arjun.id])

    const question = { kind: 'text', text: 'Why are you quiet?' } as const
    const letter = must(await writeTo(arjun.call, circle, meera, 'Why are you quiet?'))
    must(await ask(arjun.call, { circleId: circle.id, tellerId: meera.id, question, withoutJoining: false }))
    await writes(arjun.call, 'For everybody', [circle])
    const hers = await writes(meera.call, 'From Meera', [circle])
    await world.settle()
    const { items } = must(await seeLetters(meera.call))
    expect(items).toEqual([])
    expect(await seesIn(meera.call, circle)).toEqual(['From Meera'])
    expect(await theyFind()).not.toContain('Why are you quiet?')
    expect(await seesIn(appa.call, circle)).toEqual(['From Meera', 'For everybody', 'From before'])

    // To him it looks as with anybody else.
    const toAppa = must(await writeTo(arjun.call, circle, appa, 'And you?'))
    await world.settle()
    const [toHer, toHim] = [await goingTo(arjun.call, letter.id), await goingTo(arjun.call, toAppa.id)]
    expect(Object.values(toHer)).toEqual(Object.values(toHim))
    expect(must(await seePost(arjun.call, hers)).text).toBe('From Meera')
    expect(await found(arjun.call, circle)).not.toMatch(/block/i)
    expect(await writeTo(meera.call, circle, arjun, 'Hello')).toMatchObject({ ok: false, error: 'you_blocked_them' })

    must(await unblock(meera.call, arjun))
    expect(await seesIn(meera.call, circle)).toContain('For everybody')
  })

  it('21.19 a core member can take a post, memory or story out of their circle, and its author keeps it', async () => {
    const { world, arjun, meera, appa, circle } = family
    const id = await writes(meera.call, 'Our old quarrel', [circle])
    const memory = { title: 'The quarrel', text: null, happened: null, things: [], circleIds: [circle.id] }
    const { id: memoryId } = must(await meera.call('createMemory', memory))
    await world.settle()
    const takesOut = [
      ['takeOutPost', { circleId: circle.id, postId: id }],
      ['takeOutMemory', { circleId: circle.id, memoryId }],
    ] as const
    for (const [name, input] of takesOut) {
      expect(await appa.call(name, input as never)).toEqual(NOT_FOUND)
      must(await arjun.call(name, input as never))
    }
    expect(await seesIn(appa.call, circle)).toEqual([])
    expect(must(await seePost(meera.call, id)).text).toBe('Our old quarrel')
    expect(await sharePost(meera.call, id, circle)).toMatchObject({ ok: false, error: 'taken_out' })

    must(await setRole(arjun.call, circle, appa.id, 'core'))
    const nowhere = { circleId: circle.id, postId: await writes(meera.call, 'Only mine') }
    expect(await appa.call('takeOutPost', nowhere as never)).toEqual(NOT_FOUND)
  })
})
