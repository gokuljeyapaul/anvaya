import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PASSWORD, leaveCircle, newPerson, relativeIn, removeMember } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { beforeAppaJoins, joinsAsAppa, mailToPlace, memberSeenBy, saysIsThem, SECRETS } from '../support/confirming'
import type { Before, Joined } from '../support/confirming'
import { everything } from '../support/housekeeping'
import { goingTo, has, letterWorld, seeLetter, writeTo, writeToAll } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { ARJUN, ask, must } from '../support/people'
import { accepts, joins } from '../support/invitations'
import { atHome } from '../support/home'

vi.setConfig({ testTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const REFUSED = { ok: false, error: 'said_not_them' }
const REALLY = { kind: 'text', text: 'Really?' } as const

describe('saying whether that is Appa', () => {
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

  /** Whether Appa can open what Meera told him, in both forms it has. */
  async function isOpen(): Promise<boolean> {
    const [thread, letter] = [
      await appa.call('seeThread', { threadId: family.threadId }),
      await seeLetter(appa.call, family.letterId),
    ]
    expect(thread.ok).toBe(letter.ok)
    return letter.ok
  }
  /** Someone who left comes back, with the account they had. */
  async function comesBack(email: string, { call }: Pick<Joined, 'call'>): Promise<void> {
    const who = { kind: 'new', name: 'Raman', callName: 'Appa', language: 'ta-IN' } as const
    must(await family.arjun('invite', { circleId: family.circle.id, email, who }))
    await world.settle()
    const token = /\/join#([\w-]+)/.exec(world.email.sent.findLast(({ to }) => to === email)?.text ?? '')?.[1] ?? ''
    must(await accepts(call, token))
  }

  it('is Meera’s to say, and nobody can say it for her', async () => {
    const { arjun, circle } = family
    const kavya = await relativeIn(world, circle, 'Kavya')
    for (const call of [arjun, kavya.call]) must(await saysIsThem(call, circle, appa.id, true))
    expect(await isOpen()).toBe(false)
    expect(await saysIsThem(appa.call, circle, appa.id, true)).toEqual(INVALID)
    const stranger = await newPerson(world, 'Diya')
    expect(await saysIsThem(stranger.call, circle, appa.id, true)).toEqual(HIDDEN)
    expect(await isOpen()).toBe(false)
    must(await saysIsThem(family.meera.call, circle, appa.id, true))
    expect(await isOpen()).toBe(true)
  })

  it('is asked only about someone who was here before they joined', async () => {
    const { meera, circle, arjunId } = family
    const kavya = await relativeIn(world, circle, 'Kavya')
    for (const id of [arjunId, kavya.id]) expect(await saysIsThem(meera.call, circle, id, true)).toEqual(INVALID)
    expect(await saysIsThem(meera.call, circle, crypto.randomUUID(), true)).toEqual(HIDDEN)
    const fresh = await letterWorld()
    const other = await beforeAppaJoins(fresh)
    expect(await saysIsThem(other.meera.call, other.circle, other.appaId, true)).toEqual(INVALID)
    const later = await joinsAsAppa(fresh, other)
    expect(await seeLetter(later.call, other.letterId)).toEqual(HIDDEN)
  })

  it('"not them" keeps it closed, refuses anything private she writes after it, and nothing else', async () => {
    const { meera, circle, threadId } = family
    must(await saysIsThem(meera.call, circle, appa.id, false))
    expect(await memberSeenBy(meera.call, circle, appa.id)).toMatchObject({ confirmed: 'no' })
    expect(await isOpen()).toBe(false)

    const rows = await everything(world)
    expect(await writeTo(meera.call, circle, appa, SECRETS.later)).toEqual(REFUSED)
    expect(await meera.call('reply', { threadId, said: REALLY })).toEqual(REFUSED)
    const question = { circleId: circle.id, tellerId: appa.id, question: REALLY, withoutJoining: false }
    expect(await ask(meera.call, question)).toEqual(REFUSED)
    const after = await everything(world)
    for (const table of ['letter', 'thread', 'turn']) expect(after[table], table).toEqual(rows[table])

    must(await writeToAll(meera.call, circle, 'Lunch on Sunday'))
    expect((await has(appa.call)).letters).toContain('Lunch on Sunday')
    must(await writeTo(family.arjun, circle, appa, 'Did you sleep?'))
  })

  it('she can change her mind, both ways and as often as she likes', async () => {
    const { meera, circle } = family
    for (const isThem of [false, true, true, false, true]) {
      must(await saysIsThem(meera.call, circle, appa.id, isThem))
      expect(await isOpen()).toBe(isThem)
    }
    must(await writeTo(meera.call, circle, appa, SECRETS.later))
    expect((await has(appa.call)).letters).toContain(SECRETS.later)
  })

  it('Arjun, whose link it was, can say that it reached the wrong person', async () => {
    const { arjun, circle, arjunsThreadId, arjunsLetterId } = family
    must(await seeLetter(appa.call, arjunsLetterId))
    must(await saysIsThem(arjun, circle, appa.id, false))
    expect(await seeLetter(appa.call, arjunsLetterId)).toEqual(HIDDEN)
    expect(await appa.call('seeThread', { threadId: arjunsThreadId })).toEqual(HIDDEN)
    expect(await writeTo(arjun, circle, appa, 'Who is this?')).toEqual(REFUSED)
    expect(await isOpen()).toBe(false)
  })

  it('a second invitation counts for whoever sent it, not for whoever sent the first', async () => {
    const fresh = await letterWorld()
    const other = await beforeAppaJoins(fresh)
    await mailToPlace(fresh, other.arjun, other.circle, other.appaId)
    const token = await mailToPlace(fresh, other.meera.call, other.circle, other.appaId)
    const call = fresh.browser()
    must(await joins(call, token, { password: PASSWORD }))
    must(await seeLetter(call, other.letterId))
    expect(await seeLetter(call, other.arjunsLetterId)).toEqual(HIDDEN)
  })

  describe('when somebody goes', () => {
    it.each(['leaves the circle', 'closes her account'])('nothing opens because Meera %s', async (how) => {
      const { meera, circle, storyId, arjun } = family
      if (how === 'leaves the circle') must(await leaveCircle(meera.call, circle))
      else must(await closeAccount(meera.call, { password: PASSWORD }))
      expect(await appa.call('play', { turnId: storyId })).toEqual(HIDDEN)
      expect(await seeLetter(appa.call, family.letterId)).toEqual(HIDDEN)
      expect(await saysIsThem(meera.call, circle, appa.id, true)).toMatchObject({ ok: false })
      expect((await has(appa.call)).letters).not.toContain(SECRETS.letter)
      expect(must(await atHome(arjun)).circles).toHaveLength(1)
    })

    it('a letter she had opened to him stays open after she leaves, as any letter does', async () => {
      const { meera, circle, letterId } = family
      must(await saysIsThem(meera.call, circle, appa.id, true))
      must(await leaveCircle(meera.call, circle))
      must(await seeLetter(appa.call, letterId))
    })

    it('nothing opens because Appa leaves, or comes back, whoever invites him then', async () => {
      const { circle, meera } = family
      must(await leaveCircle(appa.call, circle))
      expect(await isOpen()).toBe(false)
      expect(await saysIsThem(meera.call, circle, appa.id, true)).toEqual(HIDDEN)
      await comesBack('appa@example.com', appa)
      expect(await isOpen()).toBe(false)
      expect(await memberSeenBy(meera.call, circle, appa.id)).toMatchObject({ confirmed: 'waiting' })
      must(await saysIsThem(meera.call, circle, appa.id, true))
      expect(await isOpen()).toBe(true)
    })

    it('a yes and a no still count when he comes back, because it is the same account', async () => {
      const { circle, meera, arjun } = family
      must(await saysIsThem(meera.call, circle, appa.id, true))
      must(await saysIsThem(arjun, circle, appa.id, false))
      must(await removeMember(meera.call, circle, appa.id))
      await comesBack('appa@example.com', appa)
      expect(await isOpen()).toBe(true)
      expect(await seeLetter(appa.call, family.arjunsLetterId)).toEqual(HIDDEN)
    })

    it.each(['leaves the circle', 'closes his account'])('nothing opens because Arjun %s', async (how) => {
      const { arjun, meera, circle, arjunId } = family
      if (how === 'leaves the circle') must(await leaveCircle(arjun, circle))
      else must(await closeAccount(arjun, { password: ARJUN.password }))
      expect(await isOpen()).toBe(false)
      expect(await memberSeenBy(meera.call, circle, appa.id)).toMatchObject({
        invitedBy: how === 'leaves the circle' ? { personId: arjunId, name: 'Arjun' } : null,
        confirmed: 'waiting',
      })
      must(await saysIsThem(meera.call, circle, appa.id, true))
      expect(await isOpen()).toBe(true)
    })

    it('closing the circle opens nothing: what still waited was never delivered', async () => {
      const { arjun, meera, circle, letterId, arjunsLetterId } = family
      must(await closeCircle(arjun, circle, circle.name))
      expect(await seeLetter(appa.call, letterId)).toEqual(HIDDEN)
      expect(await goingTo(meera.call, letterId)).toEqual({ Raman: 'not_delivered' })
      // One he could read stays with both, as before.
      must(await seeLetter(appa.call, arjunsLetterId))
    })

    it('what was said about Appa goes with his account', async () => {
      const { meera, circle } = family
      must(await saysIsThem(meera.call, circle, appa.id, false))
      expect((await everything(world)).member_confirmation).not.toEqual([])
      must(await closeAccount(appa.call, { password: PASSWORD }))
      expect((await everything(world)).member_confirmation).toEqual([])
    })
  })
})
