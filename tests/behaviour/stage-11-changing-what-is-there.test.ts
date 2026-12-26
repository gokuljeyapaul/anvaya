import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { addMember, invitationFor, invite, membersOf, relativeIn, send, setRole } from '../support/circles'
import type { Relative, Someone } from '../support/circles'
import { closeCircle } from '../support/closing'
import { linkToPlace } from '../support/confirming'
import { atHome } from '../support/home'
import type { List } from '../support/home'
import { accepts, joins, seesInvitation } from '../support/invitations'
import { seeInvitations, takeBackInvitation } from '../support/invited'
import {
  appaAnswers,
  appaIn,
  appaJoins,
  appaTellsAStory,
  ask,
  must,
  PAATI,
  PAATI_LOGIN,
  QUESTION,
  storyIn,
} from '../support/people'
import type { Asked } from '../support/people'
import { lends } from '../support/readings'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const UNUSABLE = { ok: false, error: 'link_unusable' }

describe('11. Circles and profiles: changing what is there', () => {
  let world: World
  let asked: Asked
  let arjun: Call
  let circle: Circle
  let meera: Someone
  let appaId: string

  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
    ;({ arjun, circle } = asked)
    appaId = appaIn(circle)
    meera = await relativeIn(world, circle, 'Meera')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const memberSeenBy = async (call: Call, id: string) => (await membersOf(call, circle)).find((one) => one.id === id)

  it('11.7 A core member can rename a circle.', async () => {
    const rename = (call: Call, name: string) => send<Circle>(call, 'changeCircle', { circleId: circle.id, name })
    expect(await rename(meera.call, "Meera's now")).toEqual(HIDDEN)
    expect(await rename(arjun, '  ')).toEqual(INVALID)

    const renamed = must(await rename(arjun, 'The Ramans'))
    expect(renamed).toEqual({ ...must(await arjun('seeCircle', { circleId: circle.id })), name: 'The Ramans' })
    expect(must(await atHome(meera.call)).circles.map(({ name }) => name)).toEqual(['The Ramans'])
  })

  it('11.8 A core member sees who is invited: their name, by whom, and until when, and the email only if they invited them. They can take an invitation back, and then its link is as dead as an unknown one.', async () => {
    must(await setRole(arjun, circle, meera.id, 'core'))
    must(await invite(arjun, circle, 'Diya'))
    const token = await invitationFor(world, 'Diya')
    const { expiresAt } = must(await seesInvitation(world.browser(), token))

    const { items } = must(await seeInvitations(arjun, circle))
    expect(items).toEqual([expect.objectContaining({ name: 'Diya', email: 'diya@example.com', expiresAt }) as unknown])
    expect(items[0]?.invitedBy).toMatchObject({ name: 'Arjun' })
    const hers = must(await seeInvitations(meera.call, circle))
    expect(hers.items).toEqual(items.map((one) => ({ ...one, email: null })))
    expect(JSON.stringify([items, hers])).not.toMatch(/#|token|link/i)

    must(await takeBackInvitation(meera.call, circle, items[0]?.id ?? ''))
    expect(await seesInvitation(world.browser(), token)).toEqual(UNUSABLE)
    expect(must(await seeInvitations(arjun, circle)).items).toEqual([])
    must(await setRole(arjun, circle, meera.id, 'member'))
    expect(await seeInvitations(meera.call, circle)).toEqual(HIDDEN)
    expect(await accepts(meera.call, token)).toEqual(UNUSABLE)
  })

  it('11.9 Each member chooses what they call another, and nobody else sees it.', async () => {
    must(await arjun('confirmSpeaker', { turnId: (await storyIn(asked)).id }))
    const calls = (callName: string | null) =>
      send<Relative>(meera.call, 'changeRelationship', { circleId: circle.id, personId: appaId, callName })
    expect(must(await calls('Thatha'))).toMatchObject({ id: appaId, callName: 'Thatha' })

    expect((await memberSeenBy(meera.call, appaId))?.callName).toBe('Thatha')
    expect(must(await atHome(meera.call)).news.map(({ from }) => from.name)).toContain('Thatha')
    expect((await memberSeenBy(arjun, appaId))?.callName).toBe('Appa')
    const appa = await appaJoins(world, asked)
    const kavya = await relativeIn(world, circle, 'Kavya')
    for (const call of [arjun, appa, kavya.call]) {
      const seen = [await call('seeCircle', { circleId: circle.id }), await atHome(call)]
      expect(JSON.stringify(seen)).not.toContain('Thatha')
    }

    must(await calls(null))
    expect((await memberSeenBy(meera.call, appaId))?.callName).toBeNull()
  })

  it('11.10 A core member can correct the name and language of somebody who hasn’t joined, and of nobody who has.', async () => {
    const correct = (call: Call, personId: string, what: object) =>
      send<Relative>(call, 'changeMember', { circleId: circle.id, personId, ...what })
    const right = { name: 'Raman Iyer', language: 'ml-IN' }
    expect(await correct(meera.call, appaId, right)).toEqual(HIDDEN)
    expect(must(await correct(arjun, appaId, right))).toMatchObject({ id: appaId, ...right, callName: 'Appa' })
    expect(await memberSeenBy(meera.call, appaId)).toMatchObject(right)

    const before = await memberSeenBy(arjun, meera.id)
    for (const what of [right, { name: 'Mira' }, { language: 'hi-IN' }, { role: 'core', name: 'Mira' }]) {
      expect(await correct(arjun, meera.id, what)).toEqual(INVALID)
    }
    expect(await memberSeenBy(arjun, meera.id)).toEqual(before)
    await appaJoins(world, asked)
    expect(await correct(arjun, appaId, { name: 'Appa' })).toEqual(INVALID)
  })

  it('11.11 Everyone can see what they said yes to, and when.', async () => {
    interface Consent {
      kind: string
      granted: boolean
      changedAt: string
    }
    const consents = async (call: Call) => must(await send<List<Consent>>(call, 'seeConsents', {})).items
    const said = async (call: Call) => (await consents(call)).map(({ kind, granted }) => [kind, granted]).toSorted()
    expect(await consents(meera.call)).toEqual([])

    must(await meera.call('setConsent', { kind: 'ai_processing', granted: true }))
    await lends(world, meera.call, [circle])
    expect(await said(meera.call)).toEqual([
      ['ai_processing', true],
      ['voice_cloning', true],
    ])
    for (const { changedAt } of await consents(meera.call)) {
      expect(Math.abs(Date.now() - Date.parse(changedAt))).toBeLessThan(60_000)
    }
    must(await meera.call('setConsent', { kind: 'ai_processing', granted: false }))
    expect(await said(meera.call)).toContainEqual(['ai_processing', false])

    // Appa said his yes beside his recording, before he had an account.
    expect(await said(await appaJoins(world, asked))).toEqual([['ai_processing', true]])
    expect(await consents(arjun)).toEqual([])
  })

  it('11.12 Closing a circle needs its exact name and a fresh proof of who they are.', async () => {
    expect((await closeCircle(arjun, circle, circle.name, { password: 'not-his-password' })).ok).toBe(false)
    expect((await closeCircle(arjun, circle, 'Another name')).ok).toBe(false)
    must(await arjun('seeCircle', { circleId: circle.id }))
    must(await closeCircle(arjun, circle, circle.name))
    expect((await arjun('seeCircle', { circleId: circle.id })).ok).toBe(false)
  })

  it('11.13 A core member can add somebody without an account to a circle that is there already. They can then be asked by a private link, and join later, exactly like the first.', async () => {
    expect(await addMember(meera.call, circle, PAATI)).toEqual(HIDDEN)
    const paati = must(await addMember(arjun, circle, PAATI))
    expect(paati).toMatchObject({ name: 'Kamala', callName: 'Paati', language: 'ta-IN', role: 'member', joined: false })
    await world.settle()
    expect(await memberSeenBy(meera.call, paati.id)).toMatchObject({ name: 'Kamala', callName: null })

    const question = { circleId: circle.id, tellerId: paati.id, question: QUESTION, withoutJoining: true }
    const { thread, linkUrl } = must(await ask(arjun, question))
    await appaAnswers(world, linkUrl)
    await world.settle()
    const story = await storyIn({ ...asked, thread })
    must(await arjun('confirmSpeaker', { turnId: story.id }))

    const token = await linkToPlace(arjun, circle, paati.id)
    const phone = world.browser()
    expect(must(await joins(phone, token, PAATI_LOGIN))).toMatchObject({ id: paati.id })
    // Nobody but whoever invited her has said that it is her.
    expect(await memberSeenBy(meera.call, paati.id)).toMatchObject({ joined: true, confirmed: 'waiting' })
    must(await phone('deleteTurn', { turnId: story.id }))
  })
})
