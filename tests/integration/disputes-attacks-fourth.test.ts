import type { Circle } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { send } from '../support/circles'
import { asks, handOver, seeGathering } from '../support/gatherings'
import { WEBM } from '../support/made/voices'
import { appaIn, arjunStartsACircle, ask, cousinIn, must, QUESTION } from '../support/people'
import { BAD, decide, dispute, holdBack, onlyCase, seeReports, takeBackReport, twoAdmins, WAR } from '../support/safety'
import { seeThread } from '../support/conversations'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** Attacks on what somebody is called, along the new roads into a question that gatherings bring. */
vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

const RUDE = `Paati ${BAD}`

describe('what the asker calls somebody, on the new roads to a private link', () => {
  let world: World
  let arjun: Call
  let circle: Circle
  let threadId: string
  let paati: { id: string }
  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle } = await arjunStartsACircle(world))
    const asked = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
    threadId = must(await ask(arjun, asked)).thread.id
    const about = { circleId: circle.id, name: 'Kamala', callName: 'Paati', language: 'ta-IN' }
    paati = must(await send<{ personId: string }>(arjun, 'addMember', about)) as unknown as { id: string }
    await world.settle()
  })
  const settles = async () => {
    await world.tick()
    await world.settle()
  }
  const calls = async (callName: string) => {
    must(await send(arjun, 'changeRelationship', { circleId: circle.id, personId: paati.id, callName }))
    await settles()
  }
  const toPaati = async () => must(await handOver(arjun, threadId, paati as never, true))
  const greeting = async (linkUrl: string) => {
    const seen = await world.browser(linkUrl)('seeQuestion', {})
    return seen.ok ? seen.data.tellerName : seen.error
  }

  it.each([
    ['was cancelled', (id: string) => arjun('cancelLink', { threadId: id })],
    ['has run out', () => world.db.query(`update link set expires_at = now() - interval '1 minute'`)],
  ])('is looked at when it changed after the last link %s, and a new one is made', async (_why, ends) => {
    const first = await toPaati()
    await settles()
    expect(await greeting(first.linkUrl)).toBe('Paati')
    await ends(first.thread.id)
    await calls(RUDE)
    const { linkUrl, thread } = await toPaati()
    await settles()
    expect(thread.id).toBe(first.thread.id)
    expect(await greeting(linkUrl)).not.toContain(BAD)
  })

  it('is looked at when a question is handed to them, or a further one is asked (held)', async () => {
    await calls(RUDE)
    const handed = await toPaati()
    await settles()
    expect(await greeting(handed.linkUrl)).toBe('link_unusable')
    const { id: gatheringId } = must(await seeGathering(arjun, threadId))
    const more = { gatheringId, withoutJoining: true }
    const further = must(await asks(arjun, circle, paati as never, 'And then?', more))
    await settles()
    expect(await greeting(further.linkUrl)).toBe('link_unusable')
    await calls('Paati')
    expect(await greeting(further.linkUrl)).toBe('Paati')
  })

  it('shows neither the old nor the new one while that is looked at (held)', async () => {
    const { linkUrl } = await toPaati()
    await settles()
    const release = holdBack({ world })
    must(await send(arjun, 'changeRelationship', { circleId: circle.id, personId: paati.id, callName: RUDE }))
    // The link isn't dead yet, so nobody says so.
    expect(await greeting(linkUrl)).toBe('still_working')
    release()
    await settles()
    expect(await greeting(linkUrl)).toBe('link_unusable')
  })

  it('loses nothing that somebody records while it changes to another kind one', async () => {
    const { linkUrl } = await toPaati()
    await settles()
    const phone = world.browser(linkUrl)
    const { audioId, uploadUrl } = must(await phone('startAnswerUpload', WEBM))
    world.upload(uploadUrl)
    const release = holdBack({ world })
    must(await send(arjun, 'changeRelationship', { circleId: circle.id, personId: paati.id, callName: 'Amma' }))
    const wait = { ok: false, error: 'still_working' }
    expect(await phone('startAnswerUpload', WEBM)).toEqual(wait)
    expect(await phone('answer', { audioId, aiAllowed: false })).toEqual(wait)
    release()
    await settles()
    must(await phone('answer', { audioId, aiAllowed: false }))
  })

  it('says that a link is dead, and no more, when nobody could open its question yet', async () => {
    const release = holdBack({ world })
    const { linkUrl } = await toPaati()
    expect(await greeting(linkUrl)).toBe('link_unusable')
    release()
    await settles()
  })

  const asksOfWar = async (text = WAR) => {
    const question = { kind: 'text', text } as const
    const asked = must(await ask(arjun, { circleId: circle.id, tellerId: paati.id, question, withoutJoining: true }))
    await settles()
    const seen = async () => must(await seeThread(arjun, asked.thread)).turns[0]
    const what = { kind: 'turn', id: (await seen())?.id ?? '' } as const
    return { ...asked, seen, what }
  }

  it('is looked at too when only a taken-back report opens a disputed question', async () => {
    const { linkUrl, what } = await asksOfWar('Did the trains run?')
    const meera = await cousinIn(world, circle)
    // Whoever hears a question can report it, and here somebody did.
    await world.db.query(
      `insert into report (check_id, by_id, category, content)
       select id, (select id from person where name = 'Meera'), 'threats', content from safety_check where turn_id = $1`,
      [what.id],
    )
    await world.db.query(`update safety_check set status = 'reported' where turn_id = $1`, [what.id])
    must(await dispute(arjun, what))
    await calls(RUDE)
    const [said] = must(await seeReports(meera)).items
    must(await takeBackReport(meera, said?.id ?? ''))
    await settles()
    expect(await greeting(linkUrl)).toBe('link_unusable')
    await calls('Paati')
    expect(await greeting(linkUrl)).toBe('Paati')
  })

  it('changes nothing about a dispute that an admin hasn’t answered', async () => {
    const { first } = await twoAdmins(world)
    const { seen, what, linkUrl } = await asksOfWar()
    must(await dispute(arjun, what))
    expect(await seen()).toMatchObject({ check: { status: 'disputed' } })
    await calls('Amma')
    const { check } = (await seen()) ?? {}
    must(await decide(first.call, (await onlyCase(first.call)).id, 'open'))
    await settles()
    expect(await greeting(linkUrl)).toBe('Amma')
    // Its author is told that it was only closed, as if they had never said that this is wrong.
    expect(check).toMatchObject({ status: 'disputed' })
  })

  it('opens nothing that an admin kept closed (held)', async () => {
    const { first } = await twoAdmins(world)
    const { what, linkUrl } = await asksOfWar()
    must(await dispute(arjun, what))
    must(await decide(first.call, (await onlyCase(first.call)).id, 'closed'))
    for (const name of ['Amma', RUDE, 'Paati']) await calls(name)
    expect(await greeting(linkUrl)).toBe('link_unusable')
  })
})
