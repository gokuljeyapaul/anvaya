import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appaTellsAStory, arjunInvitesPaati, ARJUN, FAMILY, must, PAATI, PAATI_LOGIN, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { inviteByName, joinWithPasskey } from '../support/passkeys'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const UNUSABLE = { ok: false, error: 'link_unusable' }
const HIDDEN = { ok: false, error: 'not_found' }

describe('9. Invite more family', () => {
  let world: World
  let asked: Asked

  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const membersNow = async () => must(await asked.arjun('seeCircle', { circleId: asked.circle.id })).members

  it('9.1 An invitation works once, for 7 days. One sent by email works only for that email.', async () => {
    const token = await arjunInvitesPaati(world, asked)
    const cousin = world.browser()
    must(await cousin('signUp', { ...ARJUN, email: 'someone-else@example.com' }))
    expect(await cousin('acceptInvitation', { token })).toEqual(UNUSABLE)

    const paati = world.browser()
    const me = must(await paati('join', { token, password: PAATI_LOGIN.password }))

    expect(me).toMatchObject({ name: PAATI.name, language: PAATI.language, joined: true })
    expect(await membersNow()).toContainEqual(expect.objectContaining({ id: me.id, callName: 'Paati', role: 'member' }))
    must(await world.browser()('signIn', PAATI_LOGIN))
    expect(await world.browser()('join', { token, password: 'another-password' })).toEqual(UNUSABLE)

    const late = await arjunInvitesPaati(world, asked)
    await world.db.exec(`update invitation set expires_at = expires_at - interval '7 days'`)
    expect(await paati('acceptInvitation', { token: late })).toEqual(UNUSABLE)
  })

  it('9.2 Opening or ignoring it never adds anyone.', async () => {
    const before = await membersNow()
    const token = await arjunInvitesPaati(world, asked)
    const visitor = world.browser()

    const seen = must(await visitor('seeInvitation', { token }))
    expect(seen).toMatchObject({ invitedBy: 'Arjun', circleName: 'Raman family', name: PAATI.name })
    expect(must(await visitor('seeInvitation', { token }))).toEqual(seen)
    expect(await membersNow()).toEqual(before)

    must(await visitor('declineInvitation', { token }))
    expect(await membersNow()).toEqual(before)
    expect(await visitor('join', { token, password: PAATI_LOGIN.password })).toEqual(UNUSABLE)
  })

  it("9.3 Members of one circle can't see another circle's stories.", async () => {
    const story = await storyIn(asked)
    must(await asked.arjun('confirmSpeaker', { turnId: story.id }))
    await world.settle()
    const word = must(await asked.arjun('keepWord', { turnId: story.id, word: 1 }))

    // Paati is in Arjun's other circle, and he is in both.
    const other = must(await asked.arjun('startCircle', { ...FAMILY, name: "Paati's side" }))
    const token = await arjunInvitesPaati(world, { arjun: asked.arjun, circle: other })
    const paati = world.browser()
    must(await paati('join', { token, password: PAATI_LOGIN.password }))

    expect(must(await paati('home', {}))).toMatchObject({ circles: [{ id: other.id }], news: [] })
    expect(must(await paati('ourWords', { circleId: other.id })).words).toEqual([])
    const refusals = await Promise.all([
      paati('seeCircle', { circleId: asked.circle.id }),
      paati('ourWords', { circleId: asked.circle.id }),
      paati('seeThread', { threadId: asked.thread.id }),
      paati('play', { turnId: story.id }),
      paati('keepWord', { turnId: word.turnId, word: 0 }),
      paati('reply', { threadId: asked.thread.id, said: { kind: 'text', text: 'Hello?' } }),
      paati('deleteTurn', { turnId: story.id }),
    ])
    for (const refusal of refusals) expect(refusal).toEqual(HIDDEN)
  })
  it('9.4 Without an email, Arjun passes the link on himself. Whoever uses it first has joined, and nobody else can.', async () => {
    await world.settle()
    const before = [...world.email.sent]
    const token = await inviteByName(asked.arjun, asked.circle, 'Kamala')
    await world.settle()
    expect(world.email.sent).toEqual(before)
    const { person } = must(await joinWithPasskey(world.browser(), token))
    expect(await membersNow()).toContainEqual(expect.objectContaining({ id: person.id, name: 'Kamala', joined: true }))
    const members = await membersNow()
    expect(await joinWithPasskey(world.browser(), token)).toEqual(UNUSABLE)
    expect(await membersNow()).toEqual(members)
  })
})
