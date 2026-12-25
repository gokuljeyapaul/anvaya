import { beforeEach, describe, expect, it } from 'vitest'
import { openPage } from '../../web/src/navigation/open-page'
import {
  APPA_LOGIN,
  appaAnswers,
  appaJoins,
  appaTellsAStory,
  ARJUN,
  arjunAsksAppa,
  cousinIn,
  invitationToken,
  must,
  QUESTION,
  storyIn,
  ask,
} from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { joins } from '../support/invitations'
import { atHome, hearsThread, markHeard } from '../support/home'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const UNUSABLE = { ok: false, error: 'link_unusable' }
const REPLY = { kind: 'text', text: 'Really?' } as const

describe('replying and joining', () => {
  let world: World
  let asked: Asked

  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
  })

  it('stops an older unused link once he has told his first story', async () => {
    const fresh = await createWorld()
    const { arjun, circle, thread, linkUrl } = await arjunAsksAppa(fresh)
    const second = must(
      await ask(arjun, { circleId: circle.id, tellerId: thread.tellerId, question: QUESTION, withoutJoining: true }),
    )
    must(await fresh.browser(second.linkUrl)('seeQuestion', {}))

    await appaAnswers(fresh, linkUrl)

    expect(await fresh.browser(second.linkUrl)('seeQuestion', {})).toEqual(UNUSABLE)
  })

  it('keeps replies between the two people talking', async () => {
    const { arjun, thread, circle } = asked
    must(await arjun('confirmSpeaker', { turnId: (await storyIn(asked)).id }))
    const reply = must(await arjun('reply', { threadId: thread.id, said: REPLY }))
    const cousin = await cousinIn(world, circle)

    expect(must(await cousin('seeThread', { threadId: thread.id })).turns.map((turn) => turn.kind)).toEqual([
      'question',
      'story',
    ])
    expect(await cousin('play', { turnId: reply.id })).toEqual(HIDDEN)
    expect(await cousin('reply', { threadId: thread.id, said: REPLY })).toEqual(HIDDEN)
  })

  it('emails the other person that something is waiting, with a link that needs a sign-in', async () => {
    await appaJoins(world, asked)
    must(await asked.arjun('reply', { threadId: asked.thread.id, said: REPLY }))
    await world.settle()

    const mail = world.email.sent.at(-1)
    expect(mail?.to).toBe(APPA_LOGIN.email)
    expect(mail?.text).toContain(`https://anvaya.test/threads/${asked.thread.id}`)
    // The email never quotes what was said.
    expect(mail?.text).not.toContain(REPLY.text)
  })

  it('saves the reply even if the email fails, and reports no address', async () => {
    await appaJoins(world, asked)
    world.email.broken = true
    must(await asked.arjun('reply', { threadId: asked.thread.id, said: REPLY }))
    await world.settle()

    expect(world.problems).toHaveLength(1)
    expect(String(world.problems[0])).not.toContain('@')
  })

  it('refuses an invitation that is used, replaced, expired or made up', async () => {
    const { arjun, thread } = asked
    const invite = async () => {
      const who = { kind: 'already_here', personId: thread.tellerId } as const
      must(await arjun('invite', { circleId: thread.circleId, email: APPA_LOGIN.email, who }))
      await world.settle()
      return invitationToken(world)
    }
    const join = (token: string) => joins(world.browser(), token, { password: APPA_LOGIN.password })

    const replaced = await invite()
    const expired = await invite()
    expect(await join(replaced)).toEqual(UNUSABLE)
    await world.db.exec(`update invitation set expires_at = now() - interval '1 second'`)
    expect(await join(expired)).toEqual(UNUSABLE)
    expect(await join('x'.repeat(64))).toEqual(UNUSABLE)

    const good = await invite()
    must(await join(good))
    expect(await join(good)).toEqual(UNUSABLE)
    expect(JSON.stringify((await world.db.query('select * from invitation')).rows)).not.toContain(good)
  })

  it('invites only someone in the circle who has no login, and only from a core member', async () => {
    const { arjun, circle, thread } = asked
    const invite = (call: Asked['arjun'], personId: string) =>
      call('invite', { circleId: circle.id, email: 'x@example.com', who: { kind: 'already_here', personId } })
    const cousin = await cousinIn(world, circle)

    expect(await invite(cousin, thread.tellerId)).toEqual(HIDDEN)
    expect(await invite(arjun, crypto.randomUUID())).toEqual(INVALID)
    expect(await invite(arjun, thread.askedBy)).toEqual(INVALID)
  })

  it('lets him finish joining after it was interrupted halfway', async () => {
    const who = { kind: 'already_here', personId: asked.thread.tellerId } as const
    must(await asked.arjun('invite', { circleId: asked.circle.id, email: APPA_LOGIN.email, who }))
    await world.settle()
    // The login was made, but the connection dropped before it became his.
    await world.signIn.signUp(APPA_LOGIN)

    const joined = must(await joins(world.browser(), invitationToken(world), { password: APPA_LOGIN.password }))
    expect(joined).toMatchObject({ id: asked.thread.tellerId, joined: true })
  })

  it('never takes over an account that already uses that email', async () => {
    must(await world.browser()('signUp', { ...ARJUN, ...APPA_LOGIN }))
    const who = { kind: 'already_here', personId: asked.thread.tellerId } as const
    must(await asked.arjun('invite', { circleId: asked.circle.id, email: APPA_LOGIN.email, who }))
    await world.settle()

    const token = invitationToken(world)
    const refused = { ok: false, error: 'wrong_credentials' }
    expect(await joins(world.browser(), token, { password: 'a-guess-of-ten' })).toEqual(refused)
    expect(await joins(world.browser(), token, { password: APPA_LOGIN.password })).toEqual(refused)
  })
})

describe('coming back', () => {
  let world: World
  let asked: Asked

  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
  })

  it('stops calling something new once it has been heard', async () => {
    await hearsThread(asked.arjun, asked.thread.id)
    expect(must(await atHome(asked.arjun)).news).toEqual([])

    const appa = await appaJoins(world, asked)
    must(await appa('reply', { threadId: asked.thread.id, said: REPLY }))
    expect(must(await atHome(asked.arjun)).news).toHaveLength(1)
  })

  it("never tells someone about a turn they can't hear", async () => {
    const cousin = await cousinIn(world, asked.circle)
    expect(must(await atHome(cousin)).news).toEqual([])
    expect(await markHeard(cousin, asked.thread.id, (await storyIn(asked)).id)).toEqual(HIDDEN)
  })

  it('lets only a core member remove someone, and never the last of them', async () => {
    const { arjun, circle, thread } = asked
    const cousin = await cousinIn(world, circle)
    const remove = (call: Asked['arjun'], personId: string) => call('removeMember', { circleId: circle.id, personId })

    expect(await remove(cousin, thread.tellerId)).toEqual(HIDDEN)
    expect(await remove(arjun, thread.askedBy)).toEqual({ ok: false, error: 'last_core_member' })
    expect(await remove(arjun, crypto.randomUUID())).toEqual(INVALID)
  })

  it('goes only to pages it knows after signing in', async () => {
    const nobody = world.browser()
    for (const path of ['https://elsewhere.test/', '//elsewhere.test', '/threads/../x', '/admin']) {
      expect(await openPage(nobody, path)).toEqual({ show: 'nothing_here' })
    }
  })

  it('offers to try again when offline', async () => {
    expect(await openPage(() => Promise.resolve({ ok: false, error: 'offline' }), '/')).toEqual({ show: 'try_again' })
  })
})
