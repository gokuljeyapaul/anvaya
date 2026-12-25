import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appaTellsAStory, arjunInvitesPaati, ARJUN, FAMILY, must, PAATI, PAATI_LOGIN, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { inviteByName, joinWithPasskey } from '../support/passkeys'
import { leaveCircle, newPerson, PASSWORD, relativeIn } from '../support/circles'
import { closeCircle } from '../support/closing'
import {
  allThatIsShownTo,
  beforeAppaJoins,
  joinsAsAppa,
  memberSeenBy,
  saysIsThem,
  SECRETS,
} from '../support/confirming'
import type { Before, Joined } from '../support/confirming'
import { goingTo, letterWorld, seeLetter, writeTo } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { accepts, declines, joins, seesInvitation } from '../support/invitations'
import { atHome } from '../support/home'
import { ourWords } from '../support/words'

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
    expect(await accepts(cousin, token)).toEqual(UNUSABLE)

    const paati = world.browser()
    const me = must(await joins(paati, token, { password: PAATI_LOGIN.password }))

    expect(me).toMatchObject({ name: PAATI.name, language: PAATI.language, joined: true })
    expect(await membersNow()).toContainEqual(expect.objectContaining({ id: me.id, callName: 'Paati', role: 'member' }))
    must(await world.browser()('signIn', PAATI_LOGIN))
    expect(await joins(world.browser(), token, { password: 'another-password' })).toEqual(UNUSABLE)

    const late = await arjunInvitesPaati(world, asked)
    await world.db.exec(`update invitation set expires_at = expires_at - interval '7 days'`)
    expect(await accepts(paati, late)).toEqual(UNUSABLE)
  })

  it('9.2 Opening or ignoring it never adds anyone.', async () => {
    const before = await membersNow()
    const token = await arjunInvitesPaati(world, asked)
    const visitor = world.browser()

    const seen = must(await seesInvitation(visitor, token))
    expect(seen).toMatchObject({ invitedBy: 'Arjun', circleName: 'Raman family', name: PAATI.name })
    expect(must(await seesInvitation(visitor, token))).toEqual(seen)
    expect(await membersNow()).toEqual(before)

    must(await declines(visitor, token))
    expect(await membersNow()).toEqual(before)
    expect(await joins(visitor, token, { password: PAATI_LOGIN.password })).toEqual(UNUSABLE)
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
    must(await joins(paati, token, { password: PAATI_LOGIN.password }))

    expect(must(await atHome(paati))).toMatchObject({ circles: [{ id: other.id }], news: [] })
    expect(must(await ourWords(paati, other)).items).toEqual([])
    const refusals = await Promise.all([
      paati('seeCircle', { circleId: asked.circle.id }),
      ourWords(paati, asked.circle),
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

  it('9.10 One person can send up to 30 invitations a day, and no name in an email can become a link.', async () => {
    const { call } = await newPerson(world, 'Diya')
    const circle = must(await call('startCircle', { name: 'evil.example' }))
    const invites = (n: number, name = 'R.Kumar') => {
      const who = { kind: 'new', name, callName: 'Cousin', language: 'en-IN' } as const
      return call('invite', { circleId: circle.id, email: `cousin-${String(n)}@example.com`, who })
    }
    expect(await invites(0, 'Sign in at https://evil.example')).toEqual({ ok: false, error: 'invalid_request' })
    for (let n = 0; n < 30; n += 1) must(await invites(n))
    expect(await invites(30)).toEqual({ ok: false, error: 'too_many_tries' })
    await world.settle()
    const { subject = '', text = '' } = world.email.sent.at(-1) ?? {}
    expect(text.replaceAll(/\p{Cf}/gu, '')).toContain('Hello R.Kumar')
    expect(subject.replaceAll(/\p{Cf}/gu, '')).toContain('evil.example')
    expect(subject + text.replace(/https:\/\/anvaya\.test\/\S+/, '')).not.toMatch(/\p{L}\.\p{L}/u)
  })
})

describe('9. Invite more family: someone who was here before they joined', () => {
  let world: LetterWorld
  let family: Before
  let appa: Joined

  beforeEach(async () => {
    world = await letterWorld()
    family = await beforeAppaJoins(world)
    appa = await joinsAsAppa(world, family)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('9.5 When Appa joins, everyone in the circle sees that he did, and who invited him.', async () => {
    const kavya = await relativeIn(world, family.circle, 'Kavya')
    for (const call of [family.arjun, family.meera.call, kavya.call]) {
      const seen = await memberSeenBy(call, family.circle, appa.id)
      expect(seen).toMatchObject({ joined: true, invitedBy: { personId: family.arjunId, name: 'Arjun' } })
    }
  })

  it('9.6 What is private between him and anyone but his inviter stays closed until that person says "Yes, that\'s them". Then all of it opens, with its own dates.', async () => {
    const { meera, circle, threadId, letterId, arjunsLetterId } = family
    must(await seeLetter(appa.call, arjunsLetterId))
    expect(await appa.call('seeThread', { threadId })).toEqual(HIDDEN)
    expect(await seeLetter(appa.call, letterId)).toEqual(HIDDEN)

    const { sentAt } = must(await seeLetter(meera.call, letterId))
    world.clock.pass({ days: 5 })
    must(await saysIsThem(meera.call, circle, appa.id, true))
    must(await appa.call('seeThread', { threadId }))
    expect(must(await seeLetter(appa.call, letterId)).sentAt).toBe(sentAt)
  })

  it('9.7 Nobody can say it for someone else. Whoever writes is told that it waits, and Appa is told nothing.', async () => {
    const { arjun, meera, circle, letterId } = family
    must(await saysIsThem(arjun, circle, appa.id, true))
    expect(await seeLetter(appa.call, letterId)).toEqual(HIDDEN)
    expect(await memberSeenBy(meera.call, circle, appa.id)).toMatchObject({ confirmed: 'waiting' })
    const shown = await allThatIsShownTo(appa.call, circle)
    const later = must(await writeTo(meera.call, circle, appa, SECRETS.later))
    expect(await goingTo(meera.call, later.id)).toEqual({ Raman: 'waits_for_you' })
    expect(await allThatIsShownTo(appa.call, circle)).toBe(shown)
  })

  it('9.8 After "Not them" it stays closed, and nothing private can be written to him until that person changes their mind.', async () => {
    const { meera, circle, letterId } = family
    must(await saysIsThem(meera.call, circle, appa.id, false))
    expect(await writeTo(meera.call, circle, appa, SECRETS.later)).toEqual({ ok: false, error: 'said_not_them' })
    expect(await seeLetter(appa.call, letterId)).toEqual(HIDDEN)
    must(await saysIsThem(meera.call, circle, appa.id, true))
    must(await writeTo(meera.call, circle, appa, SECRETS.later))
    must(await seeLetter(appa.call, letterId))
  })

  it('9.9 Nothing opens because somebody leaves, comes back or closes something.', async () => {
    const { arjun, meera, circle, letterId } = family
    must(await leaveCircle(arjun, circle))
    expect(await seeLetter(appa.call, letterId)).toEqual(HIDDEN)
    must(await closeCircle(meera.call, circle, circle.name, { password: PASSWORD }))
    expect(await seeLetter(appa.call, letterId)).toEqual(HIDDEN)
    expect(await goingTo(meera.call, letterId)).toEqual({ Raman: 'not_delivered' })
  })
})
