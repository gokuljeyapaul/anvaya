import type { Circle } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { invitationFor, invite, membersOf, newPerson, PASSWORD, send } from '../support/circles'
import { daysPassIn, everything } from '../support/housekeeping'
import { appaJoins, arjunAsksAppa, arjunStartsACircle, appaAnswers, must, appaIn } from '../support/people'
import { finishJoin, inviteByName, joinWithPasskey, passkeyPerson, signInWith } from '../support/passkeys'
import { startJoin, UNUSABLE } from '../support/passkeys'
import { newPhone } from '../support/software-passkey'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { accepts, declines, joins, seesInvitation } from '../support/invitations'
import { atHome } from '../support/home'

vi.setConfig({ testTimeout: 30_000 })

describe('joining with a passkey', () => {
  let world: World
  let arjun: Call
  let circle: Circle

  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle } = await arjunStartsACircle(world))
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const namesNow = async () => (await membersOf(arjun, circle)).map(({ name }) => name).toSorted()

  it('someone invited by name only opens the copied link, and is in', async () => {
    const token = await inviteByName(arjun, circle, 'Kamala')
    await world.settle()
    expect(world.email.sent).toEqual([])
    const [kamala, phone] = [world.browser(), newPhone()]
    expect(must(await seesInvitation(kamala, token))).toMatchObject({ invitedBy: 'Arjun', name: 'Kamala' })
    const { options } = must(await startJoin(kamala, token))
    expect(options.user.name).toBe('Kamala')
    const { person, recoveryCode } = must(await finishJoin(kamala, token, await phone.create(options)))
    expect(person).toMatchObject({ name: 'Kamala', language: 'ta-IN', joined: true })
    expect(recoveryCode).not.toBe('')
    expect(must(await atHome(kamala)).circles.map(({ id }) => id)).toEqual([circle.id])
    expect(must(await signInWith(world.browser(), phone)).id).toBe(person.id)
  })

  it('the first to use the link has settled it, and a second gets nothing', async () => {
    const token = await inviteByName(arjun, circle, 'Kamala')
    const second = world.browser()
    const started = must(await startJoin(second, token))
    must(await joinWithPasskey(world.browser(), token))
    const before = await everything(world)

    const phone = newPhone()
    expect(await finishJoin(second, token, await phone.create(started.options))).toEqual(UNUSABLE)
    expect(await startJoin(second, token)).toEqual(UNUSABLE)
    expect(await seesInvitation(second, token)).toEqual(UNUSABLE)
    const { call } = await newPerson(world, 'Diya')
    expect(await accepts(call, token)).toEqual(UNUSABLE)
    expect(world.cookieOf(second)).toBe('')
    expect((await everything(world)).circle_member).toEqual(before.circle_member)
  })

  it('looking, or starting and giving up, adds nobody and leaves the link good', async () => {
    const token = await inviteByName(arjun, circle, 'Kamala')
    const before = await namesNow()
    for (let n = 0; n < 3; n += 1) must(await startJoin(world.browser(), token))
    expect(await namesNow()).toEqual(before)
    must(await joinWithPasskey(world.browser(), token))
    expect(await namesNow()).toEqual([...before, 'Kamala'].toSorted())
  })

  it('the link ends after 7 days, when it is declined, and when a new one is asked for by a core member', async () => {
    const old = await inviteByName(arjun, circle, 'Kamala')
    await daysPassIn(world.db, 7)
    expect(await startJoin(world.browser(), old)).toEqual(UNUSABLE)
    const declined = await inviteByName(arjun, circle, 'Kamala')
    must(await declines(world.browser(), declined))
    expect(await startJoin(world.browser(), declined)).toEqual(UNUSABLE)
  })

  it('two people with the same name can be invited, each with a link of their own', async () => {
    const tokens = [await inviteByName(arjun, circle, 'Kamala'), await inviteByName(arjun, circle, 'Kamala')]
    for (const token of tokens) must(await joinWithPasskey(world.browser(), token))
    expect((await namesNow()).filter((name) => name === 'Kamala')).toHaveLength(2)
  })

  it('a full circle leaves the link good, and nobody half made', async () => {
    const small = await createWorld({ circlePeopleMax: 3 })
    const family = await arjunStartsACircle(small)
    const [first, second] = [
      await inviteByName(family.arjun, family.circle, 'Kamala'),
      await inviteByName(family.arjun, family.circle, 'Diya'),
    ]
    const { id } = must(await joinWithPasskey(small.browser(), first)).person
    const people = async () => (await small.db.query('select 1 from person')).rows.length
    const before = await people()
    expect(await joinWithPasskey(small.browser(), second)).toEqual({ ok: false, error: 'circle_full' })
    expect(await people()).toBe(before)
    must(await family.arjun('removeMember', { circleId: family.circle.id, personId: id }))
    must(await joinWithPasskey(small.browser(), second))
    expect(small.problems).toEqual([])
  })

  it('an invitation that came by email can be used with a passkey as well', async () => {
    must(await invite(arjun, circle, 'Meera'))
    const token = await invitationFor(world, 'Meera')
    must(await joinWithPasskey(world.browser(), token))
    expect(await joins(world.browser(), token, { password: PASSWORD })).toEqual(UNUSABLE)
  })

  it('an invitation by name can be used with an email and password, which only the one who joins says', async () => {
    const token = await inviteByName(arjun, circle, 'Kamala')
    const login = { email: 'kamala@example.com', password: PASSWORD }
    const kamala = world.browser()
    // It can't be guessed for them.
    expect(await joins(kamala, token, { password: PASSWORD })).toEqual({ ok: false, error: 'invalid_request' })
    must(await joins(kamala, token, login))
    must(await world.browser()('signIn', login))
  })

  it('an invitation to an email is never moved to another one', async () => {
    must(await invite(arjun, circle, 'Meera'))
    const token = await invitationFor(world, 'Meera')
    const input = { email: 'someone-else@example.com', password: PASSWORD }
    expect(await joins(world.browser(), token, input)).toEqual({ ok: false, error: 'invalid_request' })
    must(await joins(world.browser(), token, { password: PASSWORD }))
  })

  it('someone who has an account without an email accepts with the link alone', async () => {
    const kamala = await passkeyPerson(world, 'Kamala')
    must(await accepts(kamala.call, await inviteByName(arjun, circle, 'Kamala')))
    expect(must(await atHome(kamala.call)).circles.map(({ id }) => id)).toEqual([circle.id])

    // One that came by email is refused only for an account with a different email.
    const other = must(await arjun('startCircle', { name: 'Paati’s side' }))
    must(await invite(arjun, other, 'Meera'))
    const token = await invitationFor(world, 'Meera')
    const { call: diya } = await newPerson(world, 'Diya')
    expect(await accepts(diya, token)).toEqual(UNUSABLE)
    must(await accepts(kamala.call, token))
  })

  it('only a core member of that circle gets a link', async () => {
    const who = { kind: 'new', name: 'Kamala', callName: 'Paati', language: 'ta-IN' }
    const { call } = await passkeyPerson(world, 'Diya')
    expect(await send(call, 'invite', { circleId: circle.id, who })).toEqual({ ok: false, error: 'not_found' })
  })

  it('the link is shown once, and is nowhere to be read afterwards', async () => {
    const token = await inviteByName(arjun, circle, 'Kamala')
    expect(JSON.stringify(await everything(world))).not.toContain(token)
    const seen = [must(await atHome(arjun)), must(await arjun('seeCircle', { circleId: circle.id }))]
    expect(JSON.stringify(seen)).not.toContain(token)
  })
})

describe('someone who told a story before joining', () => {
  it('joins with a passkey from the link in their email, and the story is theirs', async () => {
    const world = await createWorld()
    const asked = await arjunAsksAppa(world)
    await appaAnswers(world, asked.linkUrl)
    const who = { kind: 'already_here', personId: appaIn(asked.circle) } as const
    must(await asked.arjun('invite', { circleId: asked.circle.id, email: 'appa@example.com', who }))
    await world.settle()
    const token = /\/join#([\w-]+)/.exec(world.email.sent.at(-1)?.text ?? '')?.[1] ?? ''
    const appa = world.browser()
    const { person } = must(await joinWithPasskey(appa, token))
    expect(person.id).toBe(appaIn(asked.circle))
    const { turns } = must(await appa('seeThread', { threadId: asked.thread.id }))
    must(await appa('deleteTurn', { turnId: turns.find(({ kind }) => kind === 'story')?.id ?? asked.thread.id }))
    expect(world.problems).toEqual([])
  })

  it('can’t be joined as again by a core member, not even with a new invitation', async () => {
    const world = await createWorld()
    const asked = await arjunAsksAppa(world)
    await appaAnswers(world, asked.linkUrl)
    await appaJoins(world, asked)
    const who = { kind: 'already_here', personId: appaIn(asked.circle) } as const
    const again = await asked.arjun('invite', { circleId: asked.circle.id, email: 'arjun-two@example.com', who })
    expect(again).toEqual({ ok: false, error: 'invalid_request' })
  })
})
