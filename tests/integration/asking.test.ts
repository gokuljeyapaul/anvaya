import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appaIn, ARJUN, arjunAsksAppa, arjunStartsACircle, must, QUESTION, ask } from '../support/people'
import { linkTokenIn } from '../support/browser'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const DAY_MS = 24 * 60 * 60 * 1000

describe('asking', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('asks in a recording, which Appa can play', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const { audioId, uploadUrl } = must(await arjun('startUpload', { contentType: 'audio/mp4' }))
    world.upload(uploadUrl)

    const question = { kind: 'audio', audioId } as const
    const asked = must(
      await ask(arjun, { circleId: circle.id, tellerId: appaIn(circle), question, withoutJoining: true }),
    )
    const seen = must(await world.browser(asked.linkUrl)('seeQuestion', {}))

    expect(asked.thread.turns).toEqual([expect.objectContaining({ kind: 'question', hasAudio: true, text: null })])
    expect(seen.originalUrl).toContain(audioId)
    expect(seen.question).toBeNull()
  })

  it("refuses a recording that never arrived, and someone else's recording", async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const askWith = (audioId: string) =>
      ask(arjun, {
        circleId: circle.id,
        tellerId: appaIn(circle),
        question: { kind: 'audio', audioId },
        withoutJoining: true,
      })
    const refused = { ok: false, error: 'invalid_request' }

    const missing = must(await arjun('startUpload', { contentType: 'audio/mp4' }))
    expect(await askWith(missing.audioId)).toEqual(refused)

    const stranger = world.browser()
    must(await stranger('signUp', { ...ARJUN, email: 'stranger@example.com' }))
    const theirs = must(await stranger('startUpload', { contentType: 'audio/mp4' }))
    world.upload(theirs.uploadUrl)
    expect(await askWith(theirs.audioId)).toEqual(refused)
  })

  it('makes a link that lasts 7 days and stores only its hash', async () => {
    const { linkUrl, expiresAt } = await arjunAsksAppa(world)
    const { rows } = await world.db.query<{ token_hash: string }>('select * from link')

    expect(linkTokenIn(linkUrl).length).toBeGreaterThanOrEqual(43)
    expect(JSON.stringify(rows)).not.toContain(linkTokenIn(linkUrl))
    expect(Math.abs(Date.parse(expiresAt ?? '') - Date.now() - 7 * DAY_MS)).toBeLessThan(60_000)
  })

  it('answers a made-up link exactly like an expired one', async () => {
    const madeUp = `https://anvaya.test/answer#${'x'.repeat(43)}`
    expect(await world.browser(madeUp)('seeQuestion', {})).toEqual({ ok: false, error: 'link_unusable' })
  })

  it('stops a link working once its teller leaves the circle', async () => {
    const { linkUrl } = await arjunAsksAppa(world)
    await world.db.exec(`update circle_member set removed_at = now() where role = 'member'`)

    expect(await world.browser(linkUrl)('seeQuestion', {})).toEqual({ ok: false, error: 'link_unusable' })
  })

  it('lets only the person who asked cancel the link', async () => {
    const { circle, thread, linkUrl } = await arjunAsksAppa(world)
    const cousin = world.browser()
    const { id } = must(await cousin('signUp', { ...ARJUN, email: 'cousin@example.com' }))
    const cancel = () => cousin('cancelLink', { threadId: thread.id })
    const hidden = { ok: false, error: 'not_found' }

    expect(await cancel()).toEqual(hidden)
    await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
      circle.id,
      id,
    ])
    expect(await cancel()).toEqual(hidden)
    must(await world.browser(linkUrl)('seeQuestion', {}))
  })

  it('refuses to ask in a circle you are not in, or to ask someone outside it', async () => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const stranger = world.browser()
    const { id: strangerId } = must(await stranger('signUp', { ...ARJUN, email: 'stranger@example.com' }))

    expect(
      await ask(stranger, { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }),
    ).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(
      await ask(arjun, { circleId: circle.id, tellerId: strangerId, question: QUESTION, withoutJoining: true }),
    ).toEqual({
      ok: false,
      error: 'invalid_request',
    })
  })
})
