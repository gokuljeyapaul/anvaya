import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD, relativeIn, send, setRole } from '../support/circles'
import { saysIsThem } from '../support/confirming'
import { markHeard } from '../support/home'
import { everything } from '../support/housekeeping'
import { joinWithPasskey } from '../support/passkeys'
import { arjunAsksAppa, invitationToken, must, storyIn, appaIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { accepts, joins } from '../support/invitations'
import { WEBM } from '../support/made/voices'

vi.setConfig({ testTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }

describe('Appa records from his link, joins, and only then presses send', () => {
  let world: World
  let asked: Asked
  let link: Call
  let threadId: string

  beforeEach(async () => {
    world = await createWorld()
    asked = await arjunAsksAppa(world)
    link = world.browser(asked.linkUrl)
    const seen = must(await send<{ threadId?: string }>(link, 'seeQuestion', {}))
    expect(seen.threadId, 'the thread he answers').toBe(asked.thread.id)
    threadId = seen.threadId ?? ''
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  async function records(call: Call, how: 'startAnswerUpload' | 'startUpload'): Promise<string> {
    const { audioId, uploadUrl } = must(await call(how, WEBM))
    world.upload(uploadUrl)
    return audioId
  }
  async function invites(call: Call): Promise<string> {
    const who = { kind: 'already_here', personId: appaIn(asked.circle) } as const
    must(await call('invite', { circleId: asked.circle.id, email: 'appa@example.com', who }))
    await world.settle()
    return invitationToken(world)
  }
  async function byPassword(token: string): Promise<Call> {
    const appa = world.browser()
    must(await joins(appa, token, { password: PASSWORD }))
    return appa
  }
  const sends = (call: Call, audioId: string) =>
    send<{ kind: string }>(call, 'reply', { threadId, said: { kind: 'audio', audioId } })
  const allowsAi = (call: Call, granted: boolean) => call('setConsent', { kind: 'ai_processing', granted })

  const WAYS: [string, (token: string) => Promise<Call>][] = [
    ['a password', byPassword],
    [
      'a passkey',
      async (token) => {
        const appa = world.browser()
        must(await joinWithPasskey(appa, token))
        return appa
      },
    ],
    [
      'the account he had',
      async (token) => {
        const { call } = await newPerson(world, 'Appa')
        must(await accepts(call, token))
        return call
      },
    ],
  ]
  it.each(WAYS)('with %s: the same recording is his story, once, and Arjun can hear it', async (_way, comeIn) => {
    const audioId = await records(link, 'startAnswerUpload')
    const appa = await comeIn(await invites(asked.arjun))
    expect(await link('answer', { audioId, aiAllowed: true })).toEqual({ ok: false, error: 'link_unusable' })

    must(await allowsAi(appa, true))
    expect(must(await sends(appa, audioId)).kind).toBe('story')
    // The phone may not have heard back.
    await sends(appa, audioId)
    await world.settle()

    const { turns } = must(await asked.arjun('seeThread', { threadId: asked.thread.id }))
    expect(turns.map(({ kind }) => kind)).toEqual(['question', 'story'])
    const story = await storyIn(asked)
    must(await asked.arjun('play', { turnId: story.id }))
    expect(story.understanding?.status).toBe('ready')
  })

  it('a no to AI in his account counts for a story recorded from the link', async () => {
    const audioId = await records(link, 'startAnswerUpload')
    const appa = await byPassword(await invites(asked.arjun))
    must(await allowsAi(appa, false))
    must(await sends(appa, audioId))
    await world.settle()
    expect(world.ai.calls).toEqual([])
    expect((await storyIn(asked)).understanding).toBeNull()
  })

  it('a recording that never left his phone is uploaded from his account', async () => {
    const appa = await byPassword(await invites(asked.arjun))
    must(await sends(appa, await records(appa, 'startUpload')))
    await storyIn(asked)
  })

  it('invited by Meera, he can’t send it until Arjun says that it is him, and then the same recording goes', async () => {
    const meera = await relativeIn(world, asked.circle, 'Meera')
    must(await setRole(asked.arjun, asked.circle, meera.id, 'core'))
    const audioId = await records(link, 'startAnswerUpload')
    const appa = await byPassword(await invites(meera.call))
    expect(await sends(appa, audioId)).toEqual(HIDDEN)

    must(await saysIsThem(asked.arjun, asked.circle, appaIn(asked.circle), true))
    expect(must(await sends(appa, audioId)).kind).toBe('story')
  })

  it('the thread alone opens nothing for a stranger, and his recording is no use to them', async () => {
    const his = await records(link, 'startAnswerUpload')
    const stranger = await newPerson(world, 'Diya')
    const theirs = await records(stranger.call, 'startUpload')
    const before = (await everything(world)).turn
    for (const audioId of [his, theirs]) expect(await sends(stranger.call, audioId)).toEqual(HIDDEN)
    expect(await send(stranger.call, 'seeThread', { threadId })).toEqual(HIDDEN)
    expect(await markHeard(stranger.call, threadId, crypto.randomUUID())).toEqual(HIDDEN)
    for (const call of [link, world.browser()]) {
      expect(await send(call, 'seeThread', { threadId })).toEqual({ ok: false, error: 'sign_in_required' })
      expect(await sends(call, his)).toEqual({ ok: false, error: 'sign_in_required' })
    }
    expect((await everything(world)).turn).toEqual(before)
  })
})
