import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calmFamily, NOTHING, waitIsOver, watches } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { openView } from '../support/children'
import { invitationFor, invite, leaveCircle, PASSWORD, relativeIn, send, setRole } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeCircle } from '../support/closing'
import { beforeAppaJoins, joinsAsAppa, saysIsThem } from '../support/confirming'
import { asks, tells } from '../support/conversations'
import { hearsThread, seeNews } from '../support/home'
import { everything } from '../support/housekeeping'
import { accepts } from '../support/invitations'
import { goingTo, letterWorld, sendLetter, writeTo, writeToAll } from '../support/letters'
import { createMemory, unshareMemory } from '../support/memories'
import { must } from '../support/people'
import { BAD, block, found, holdBack, NOT_FOUND, report, takeBackReport } from '../support/safety'
import { hasNew, isNew, markSeen } from '../support/seen'
import { createPost, seeCircleTimeline, unsharePost, writes } from '../support/timelines'
import type { World } from '../support/world'

/** What the ring may tell, and who may learn what somebody has opened. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

let family: CalmFamily
beforeEach(async () => {
  family = await calmFamily()
})
afterEach(() => {
  expect(family.world.problems).toEqual([])
})
const kept = async () => (await family.world.db.query('select * from seen')).rows
const SQL = fileURLToPath(new URL('../../db/migrations/0160_seen.sql', import.meta.url))
/** As if this migration had come only now. */
async function migrates({ db }: World) {
  await db.exec('drop table seen; alter table circle_member drop column came_at')
  await db.exec(await readFile(SQL, 'utf8'))
}
/** One of each that Arjun shares with everybody. */
async function shares(text: string) {
  const { arjun, circle } = family
  const post = await writes(arjun.call, text, [circle])
  const { id: memory } = must(await createMemory(arjun.call, { title: text, circleIds: [circle.id] }))
  const { id: letter } = must(await writeToAll(arjun.call, circle, text))
  await family.world.settle()
  return [
    ['post', post],
    ['memory', memory],
    ['letter', letter],
  ] as const
}
/** The ring, and whether anything on that timeline explains it. They must never differ. */
async function ringOf({ call }: Someone) {
  const { items } = must(await seeCircleTimeline(call, family.circle))
  const ring = await hasNew(call, family.circle)
  expect(ring).toBe(items.some((one) => one.isNew))
  return ring
}

describe('the ring', () => {
  it('says nothing of what is held, nor can that be marked', async () => {
    const { meera, appa } = family
    for (const [kind, id] of await shares(BAD)) {
      expect(await markSeen(meera.call, kind, id)).toEqual(NOT_FOUND)
      expect(await markSeen(meera.call, kind, crypto.randomUUID())).toEqual(NOT_FOUND)
      expect(await isNew(meera.call, id)).toBeUndefined()
    }
    expect([await ringOf(meera), await ringOf(appa), await kept()]).toEqual([false, false, []])
  })

  it.each<[string, (which: Awaited<ReturnType<typeof shares>>) => Promise<unknown>]>([
    [
      'reported all of it',
      async (all) => {
        for (const [kind, id] of all) must(await report(family.meera.call, { kind, id }))
      },
    ],
    ['blocked whoever it is from', async () => must(await block(family.meera.call, family.arjun))],
  ])('is out for whoever %s, and nobody else notices', async (what, happens) => {
    const { meera, appa, arjun, world } = family
    const all = await shares('Mangoes')
    expect(await ringOf(meera)).toBe(true)
    const his = await found(arjun.call, family.circle)
    await happens(all)
    await world.settle()
    expect(await ringOf(meera)).toBe(false)
    await ringOf(appa)
    if (what.startsWith('blocked')) expect(await found(arjun.call, family.circle)).toBe(his)
  })

  it('never lights up for what nobody can find there, once its author has left or it was taken out', async () => {
    const { world, meera, appa, arjun, circle } = family
    const all = await shares('Mangoes')
    must(await send(meera.call, 'takeOutPost', { circleId: circle.id, postId: all[0][1] }))
    await ringOf(appa)
    must(await leaveCircle(arjun.call, circle))
    await world.settle()
    await ringOf(appa)
    await ringOf(meera)
  })
})

it('nobody learns that somebody has opened something, neither who made it nor who runs the circle', async () => {
  const { world, arjun, meera, appa, circle } = family
  must(await setRole(arjun.call, circle, appa.id, 'core'))
  const all = [
    ...(await shares('Mangoes')),
    ['letter', must(await writeTo(arjun.call, circle, meera, 'You')).id] as const,
  ]
  const thread = await asks(arjun, circle, meera)
  await tells(meera, arjun, thread)
  await world.settle()
  const others = [arjun, appa]
  const looks = async () => [
    ...(await Promise.all(others.map(({ call }) => found(call, circle)))),
    await goingTo(arjun.call, all[3]?.[1] ?? ''),
  ]
  const before = await looks()
  const screens = await Promise.all(others.map(({ call }) => watches(call)))
  for (const [kind, id] of all) must(await markSeen(meera.call, kind, id))
  await world.settle()
  await world.tick()
  expect(await looks()).toEqual(before)
  for (const hears of screens) expect(await hears()).toMatchObject(NOTHING)
  // Asking the other way round says nothing either.
  for (const [kind, id] of all.slice(0, 3))
    expect(await markSeen(arjun.call, kind, id)).toMatchObject({ ok: true, data: { done: true } })
  expect(await kept()).toHaveLength(4)
})

it('a phone in a child’s hand marks nothing', async () => {
  const { meera, childId } = family
  const all = await shares('Mangoes')
  must(await openView(meera.call, childId))
  const before = await everything(family.world)
  for (const [kind, id] of all) {
    expect(await markSeen(meera.call, kind, id)).toEqual({ ok: false, error: 'child_view_open' })
  }
  expect(await everything(family.world)).toEqual(before)
})

it('for a circle they have left nothing can be marked', async () => {
  const { meera, circle } = family
  const all = await shares('Mangoes')
  must(await leaveCircle(meera.call, circle))
  for (const [kind, id] of all) expect(await markSeen(meera.call, kind, id)).toEqual(NOT_FOUND)
  expect(await kept()).toEqual([])
})

/** SPEC: "It goes … when they leave the circle or it closes. Coming back, they begin afresh." */
it.each(['a post', 'a memory'])(
  'nothing is kept after leaving, also of %s that was taken back before',
  async (what) => {
    const { world, arjun, meera, circle } = family
    const [post, memory] = await shares('Mangoes')
    const [kind, id] = what === 'a post' ? post : memory
    must(await markSeen(meera.call, kind, id))
    must(await (what === 'a post' ? unsharePost : unshareMemory)(arjun.call, id, circle))
    must(await leaveCircle(meera.call, circle))
    await world.settle()
    expect(await kept()).toEqual([])
  },
)

it('nor after the circle closes, of what was taken out or taken back before', async () => {
  const { world, arjun, meera, appa, circle } = family
  const [post, memory] = await shares('Mangoes')
  for (const { call } of [meera, appa]) {
    for (const [kind, id] of [post, memory]) must(await markSeen(call, kind, id))
  }
  must(await send(meera.call, 'takeOutPost', { circleId: circle.id, postId: post[1] }))
  must(await unshareMemory(arjun.call, memory[1], circle))
  must(await leaveCircle(appa.call, circle))
  expect(await kept(), 'Meera’s').toHaveLength(2)
  must(await closeCircle(arjun.call, circle, circle.name, { password: PASSWORD }))
  await world.settle()
  expect(await kept()).toEqual([])
})

describe('somebody who took a place that was there', () => {
  it('sees no sign of what was between two until that one says it is them, and then it is new', async () => {
    const world = await letterWorld()
    const before = await beforeAppaJoins(world)
    const appa = await joinsAsAppa(world, before)
    const { circle, letterId, toAllId, threadId, meera } = before
    expect(await markSeen(appa.call, 'letter', letterId)).toEqual(NOT_FOUND)
    expect([await isNew(appa.call, letterId), await isNew(appa.call, toAllId)]).toEqual([undefined, false])
    const news = JSON.stringify(must(await seeNews(appa.call)))
    expect(news).not.toContain(threadId)
    must(await saysIsThem(meera.call, circle, appa.id, true))
    expect(await isNew(appa.call, letterId)).toBe(true)
    // Who wrote it isn't told that it was still unopened, or is by now.
    must(await markSeen(appa.call, 'letter', letterId))
    expect(world.problems).toEqual([])
  })
})

describe('the migration, on a family that is there', () => {
  it('leaves the ring dark, but for what still waits, once that opens', async () => {
    const { world, meera, appa, circle, childId } = family
    await shares('Mangoes')
    const forHer = { forChildId: childId, circleIds: [circle.id] }
    const { id: post } = must(await createPost(meera.call, { text: 'She walks', ...forHer }))
    const letter = must(
      await sendLetter(meera.call, circle, { to: 'everyone', text: 'She walks', forChildId: childId }),
    )
    await world.settle()
    await migrates(world)
    expect(await ringOf(appa)).toBe(false)
    await waitIsOver(world)
    expect([await isNew(appa.call, post), await isNew(appa.call, letter.id)]).toEqual([true, true])
  })

  it('doesn’t point at what was open before and only looked at again that day, once it is back', async () => {
    const { world, appa, meera } = family
    const all = await shares('Mangoes')
    // Meera reports them, and takes that back after the migration.
    const reports: string[] = []
    // The same words were looked at before, and that is remembered.
    await world.db.query('delete from safety_look')
    const letGo = holdBack(family)
    for (const [kind, id] of all) reports.push(must(await report(meera.call, { kind, id }, 'intimate')).id)
    const statuses = await world.db.query(`select 1 from safety_check where status <> 'fine'`)
    expect(statuses.rows).toHaveLength(3)
    await migrates(world)
    for (const id of reports) must(await takeBackReport(meera.call, id))
    letGo()
    await world.settle()
    const news = await Promise.all(all.map(async ([kind, id]) => [kind, await isNew(appa.call, id)]))
    // Everything else from before is dark, so a light would say what was held.
    expect(news).toEqual(all.map(([kind]) => [kind, false]))
  })

  it('leaves a personal letter new that its reader can’t see yet, because nobody has said it is them', async () => {
    const world = await letterWorld()
    const before = await beforeAppaJoins(world)
    const appa = await joinsAsAppa(world, before)
    await migrates(world)
    must(await saysIsThem(before.meera.call, before.circle, appa.id, true))
    expect(await isNew(appa.call, before.letterId)).toBe(true)
  })
})

it('coming back, only what waits for them alone is new, and hearing it puts the ring out', async () => {
  const { world, arjun, meera, circle } = family
  const thread = await asks(arjun, circle, meera)
  must(await leaveCircle(meera.call, circle))
  await shares('Away')
  must(await invite(arjun.call, circle, 'Meera'))
  must(await accepts(meera.call, await invitationFor(world, 'Meera')))
  const kamala = await relativeIn(world, circle, 'Kamala')
  expect([await ringOf(meera), await ringOf(kamala)]).toEqual([true, false])
  await hearsThread(meera.call, thread.id)
  expect(await ringOf(meera)).toBe(false)
})
