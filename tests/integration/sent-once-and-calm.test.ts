import type { Circle, Output } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Result } from '../../web/src/api/client'
import { calmFamily, minutesUntil, WAIT, waitIsOver } from '../support/calm'
import type { CalmFamily } from '../support/calm'
import { newPerson, PASSWORD, send } from '../support/circles'
import { closeCircle } from '../support/closing'
import { clearsAll, daysPass, everything } from '../support/housekeeping'
import { minutesPass } from '../support/letter-drafts'
import { sendLetter, takeBack } from '../support/letters'
import { appaIn, arjunStartsACircle, FAMILY, must, QUESTION } from '../support/people'
import { createPost, deletePost } from '../support/timelines'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

const ID = '11111111-1111-4111-8111-111111111111'
const NOT_FOUND = { ok: false, error: 'not_found' }
/** Every time in it, wherever it stands. */
const opensIn = (thing: unknown) => [...JSON.stringify(thing).matchAll(/"opensAt":"([^"]+)"/g)].map(([, at]) => at)

describe('sent again while the first still waits its ten minutes', () => {
  let family: CalmFamily
  beforeEach(async () => {
    family = await calmFamily()
  })
  afterEach(() => {
    expect(family.world.problems).toEqual([])
  })
  const shares = () => {
    const { meera, circle, childId } = family
    return createPost(meera.call, { text: 'She walks!', circleIds: [circle.id], forChildId: childId, sendId: ID })
  }
  const writes = () => {
    const { meera, circle, childId } = family
    return sendLetter(meera.call, circle, {
      ...{ to: 'everyone', text: 'She walks!', forChildId: childId },
      ...{ sendId: ID },
    })
  }
  const asks = () => {
    const { meera, circle, arjun, childId } = family
    const question = { kind: 'text', text: 'Why is the sea salty?' }
    const input = { circleId: circle.id, tellerId: arjun.id, question, forChildId: childId, sendId: ID }
    return send<Output<'ask'>>(meera.call, 'ask', { ...input, withoutJoining: false })
  }
  const THINGS: [string, () => Promise<Result<unknown>>][] = [
    ['a post', shares],
    ['a letter', writes],
    ['a question', asks],
  ]

  it.each(THINGS)('%s opens when it would have, with no new wait', async (_what, sends) => {
    const { world } = family
    const first = opensIn(must(await sends()))
    expect(first.length).toBeGreaterThan(0)
    await world.settle()
    await minutesPass(world, WAIT - 3)
    const before = await everything(world)
    const again = opensIn(must(await sends()))
    await world.settle()
    expect(again).toHaveLength(first.length)
    for (const at of again) expect(minutesUntil(at)).toBeLessThanOrEqual(3.1)
    expect(await everything(world)).toEqual(before)
    await minutesPass(world, 4)
    await world.tick()
    expect(opensIn(must(await sends()))).toEqual([])
  })

  it.each<[string, () => Promise<Result<unknown>>, (made: { id: string }) => Promise<Result<unknown>>]>([
    ['a post', shares, async ({ id }) => deletePost(family.meera.call, id)],
    ['a letter', writes, async ({ id }) => takeBack(family.meera.call, id)],
    [
      'a question',
      async () => {
        const asked = await asks()
        return asked.ok ? { ok: true, data: { id: asked.data.thread.turns[0]?.id } } : asked
      },
      async ({ id }) => family.meera.call('deleteTurn', { turnId: id }),
    ],
  ])('%s that was taken back meanwhile stays not_found, also once the wait is over', async (_what, sends, stops) => {
    const { world } = family
    must(await stops(must(await sends()) as { id: string }))
    expect(await sends()).toEqual(NOT_FOUND)
    await waitIsOver(world)
    expect(await sends()).toEqual(NOT_FOUND)
    for (const table of ['post', 'letter', 'thread'])
      expect((await world.db.query(`select 1 from ${table}`)).rows).toEqual([])
  })

  it('a post that was taken out of the circle meanwhile isn’t shared again', async () => {
    const { world, meera, circle } = family
    const { id } = must(await shares())
    must(await meera.call('unsharePost', { postId: id, circleId: circle.id }))
    expect(must(await shares())).toMatchObject({ id, circles: [] })
    await waitIsOver(world)
    expect((await world.db.query('select 1 from post_circle')).rows).toEqual([])
  })
})

describe('a private link', () => {
  const setUp = async () => {
    const world = await createWorld()
    const { arjun, circle } = await arjunStartsACircle(world)
    const input = {
      circleId: circle.id,
      tellerId: appaIn(circle),
      question: QUESTION,
      withoutJoining: true,
      sendId: ID,
    }
    return { world, arjun, asks: async () => must(await send<Output<'ask'>>(arjun, 'ask', input)) }
  }
  type SetUp = Awaited<ReturnType<typeof setUp>>
  const opens = ({ world }: SetUp, linkUrl: string) => world.browser(linkUrl)('seeQuestion', {})

  it('that was cancelled stays dead when the question is sent again', async () => {
    const family = await setUp()
    const { linkUrl, thread } = await family.asks()
    must(await family.arjun('cancelLink', { threadId: thread.id }))
    const dead = await opens(family, linkUrl)
    expect(dead).toMatchObject({ ok: false, error: 'link_unusable' })
    const again = await family.asks()
    expect(again.thread.id).toBe(thread.id)
    expect(await opens(family, again.linkUrl)).toEqual(dead)
    expect((await family.world.db.query('select 1 from link where cancelled_at is null')).rows).toEqual([])
  })

  it('stays dead even when the same id asks something new, long after the first was forgotten', async () => {
    const family = await setUp()
    const first = await family.asks()
    must(await family.arjun('cancelLink', { threadId: first.thread.id }))
    await daysPass(family.world, 40)
    await clearsAll(family.world)
    const other = await family.asks()
    expect(other.thread.id).not.toBe(first.thread.id)
    expect(other.linkUrl).not.toBe(first.linkUrl)
    must(await opens(family, other.linkUrl))
    expect(await opens(family, first.linkUrl)).toMatchObject({ ok: false, error: 'link_unusable' })
  })
})

describe('starting a circle', () => {
  it('twice under one id is one circle, with one Appa', async () => {
    const world = await createWorld()
    const { call } = await newPerson(world, 'Arjun')
    const starts = (more: object = {}) => send<Circle>(call, 'startCircle', { ...FAMILY, sendId: ID, ...more })
    const first = must(await starts())
    await world.settle()
    const before = await everything(world)
    expect(must(await starts())).toEqual(must(await call('seeCircle', { circleId: first.id })))
    await world.settle()
    expect(await everything(world)).toEqual(before)
    expect(await starts({ name: 'Another' })).toEqual({ ok: false, error: 'already_sent' })
    must(await starts({ sendId: undefined }))
    expect(must(await call('seeCircles', {})).items).toHaveLength(2)
  })

  it('gives back the first also once they are in as many as one can be', async () => {
    const world = await createWorld()
    world.change({ circlesPerPersonMax: 1 })
    const { call } = await newPerson(world, 'Arjun')
    const starts = (more: object = {}) => send<Circle>(call, 'startCircle', { ...FAMILY, sendId: ID, ...more })
    const { id } = must(await starts())
    expect(await starts({ sendId: undefined })).toEqual({ ok: false, error: 'too_many_circles' })
    expect(must(await starts()).id).toBe(id)
    expect(must(await call('seeCircles', {})).items).toHaveLength(1)
  })

  it('refused because of that, it leaves nothing, and works under the same id once there is room', async () => {
    const world = await createWorld()
    world.change({ circlesPerPersonMax: 1 })
    const { call } = await newPerson(world, 'Arjun')
    const first = must(await send<Circle>(call, 'startCircle', { name: 'First' }))
    const starts = () => send<Circle>(call, 'startCircle', { ...FAMILY, sendId: ID })
    expect(await starts()).toEqual({ ok: false, error: 'too_many_circles' })
    expect((await world.db.query('select 1 from sent_once')).rows).toEqual([])
    must(await closeCircle(call, first, 'First', { password: PASSWORD }))
    must(await starts())
  })

  it('that they have closed since is not_found, and not started again', async () => {
    const world = await createWorld()
    const { arjun: call } = await arjunStartsACircle(world)
    const starts = () => send<Circle>(call, 'startCircle', { name: 'Another', sendId: ID })
    const { id } = must(await starts())
    must(await closeCircle(call, { id }, 'Another'))
    expect(await starts()).toEqual(NOT_FOUND)
    expect(must(await call('seeCircles', {})).items).toHaveLength(1)
  })
})
