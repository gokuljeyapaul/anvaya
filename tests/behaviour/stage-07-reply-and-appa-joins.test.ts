import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  APPA_LOGIN,
  appaJoins,
  appaTellsAStory,
  must,
  QUESTION,
  storyIn,
  ask,
  authorOf,
  appaIn,
} from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

const REPLY = { kind: 'text', text: 'Is that why Paati laughed?' } as const

describe('7. Reply, and Appa joins', () => {
  let world: World

  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it('7.1 Hearing replies and answering again always need a sign-in.', async () => {
    const asked = await appaTellsAStory(world)
    const { arjun, circle, thread } = asked
    must(await arjun('reply', { threadId: thread.id, said: REPLY }))

    // His old link shows nothing, and a new question gives no link that opens without signing in.
    const withLink = world.browser(asked.linkUrl)
    expect(await withLink('seeQuestion', {})).toEqual({ ok: false, error: 'link_unusable' })
    expect(await withLink('seeThread', { threadId: thread.id })).toEqual({ ok: false, error: 'sign_in_required' })
    const again = must(
      await ask(arjun, {
        circleId: thread.circleId,
        tellerId: appaIn(circle),
        question: QUESTION,
        withoutJoining: true,
      }),
    )
    expect(again.expiresAt).toBeNull()
    expect(again.linkUrl).toBe(`https://anvaya.test/threads/${again.thread.id}`)

    const appa = await appaJoins(world, asked)

    const heard = must(await appa('seeThread', { threadId: thread.id }))
    expect(heard.turns.map((turn) => turn.kind)).toEqual(['question', 'story', 'reply'])
    const answer = must(
      await appa('reply', { threadId: again.thread.id, said: { kind: 'text', text: 'Another time...' } }),
    )
    expect(answer).toMatchObject({ author: { personId: appaIn(circle), name: 'Raman' }, kind: 'story' })
  })

  it('7.2 The story Appa told before joining is still his afterwards.', async () => {
    const asked = await appaTellsAStory(world)
    const before = await storyIn(asked)

    const appa = await appaJoins(world, asked)

    const me = must(await atHome(appa)).me
    expect(me).toMatchObject({ id: authorOf(before).personId, joined: true })
    must(await appa('play', { turnId: before.id }))
    expect(authorOf(await storyIn(asked)).personId).toBe(me.id)
    expect(must(await world.browser()('signIn', APPA_LOGIN)).id).toBe(me.id)
  })
})
