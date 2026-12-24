import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  APPA_LOGIN,
  appaTellsAStory,
  ARJUN,
  arjunInvitesPaati,
  invitationToken,
  must,
  PAATI,
  PAATI_LOGIN,
  storyIn,
} from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const UNUSABLE = { ok: false, error: 'link_unusable' }

describe('inviting', () => {
  let world: World
  let asked: Asked

  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const inviteAppa = async () => {
    const who = { kind: 'already_here', personId: asked.thread.tellerId } as const
    must(await asked.arjun('invite', { circleId: asked.circle.id, email: APPA_LOGIN.email, who }))
    await world.settle()
    return invitationToken(world)
  }

  it('lets someone who uses Google accept, and stays signed in as themselves', async () => {
    const paati = world.browser()
    must(await paati('startGoogle', {}))
    const me = must(await paati('finishGoogle', { code: PAATI_LOGIN.email, state: 'state-1' }))
    const token = await arjunInvitesPaati(world, asked)

    must(await paati('acceptInvitation', { token }))

    const { members } = must(await asked.arjun('seeCircle', { circleId: asked.circle.id }))
    expect(members).toContainEqual(expect.objectContaining({ id: me.id, callName: 'Paati' }))
    expect(must(await paati('home', {})).circles).toHaveLength(1)
    expect(await paati('acceptInvitation', { token })).toEqual(UNUSABLE)
  })

  it('gives someone who already has an account the stories they told before', async () => {
    const appa = world.browser()
    const me = must(await appa('signUp', { ...ARJUN, ...APPA_LOGIN, name: 'Raman' }))
    const story = await storyIn(asked)

    must(await appa('acceptInvitation', { token: await inviteAppa() }))

    expect(await storyIn(asked)).toMatchObject({ id: story.id, authorId: me.id })
    must(await appa('play', { turnId: story.id }))
    const { members } = must(await asked.arjun('seeCircle', { circleId: asked.circle.id }))
    expect(members.filter((member) => member.callName === 'Appa')).toEqual([expect.objectContaining({ id: me.id })])
    expect(members).toHaveLength(2)
    must(await appa('deleteTurn', { turnId: story.id }))
  })

  it("never moves a joined person's stories to someone else", async () => {
    const { rows } = await world.db.query<{ id: string }>(`select id from person where login_id is null`)
    const change = world.db.query('update turn set author_id = $1', [rows[0]?.id])
    await expect(change).rejects.toThrow('never changed')
  })

  it('refuses an invitation meant for Appa from someone already in the circle', async () => {
    const who = { kind: 'already_here', personId: asked.thread.tellerId } as const
    must(await asked.arjun('invite', { circleId: asked.circle.id, email: ARJUN.email, who }))
    await world.settle()

    expect(await asked.arjun('acceptInvitation', { token: invitationToken(world) })).toEqual(UNUSABLE)
    expect((await storyIn(asked)).authorId).toBe(asked.thread.tellerId)
  })

  it('welcomes back someone who was removed', async () => {
    const paati = world.browser()
    const token = await arjunInvitesPaati(world, asked)
    const me = must(await paati('join', { token, password: PAATI_LOGIN.password }))
    must(await asked.arjun('removeMember', { circleId: asked.circle.id, personId: me.id }))

    must(await paati('acceptInvitation', { token: await arjunInvitesPaati(world, asked) }))

    expect(must(await paati('home', {})).circles).toHaveLength(1)
  })

  it('needs a new invitation after a no', async () => {
    const first = await arjunInvitesPaati(world, asked)
    must(await world.browser()('declineInvitation', { token: first }))
    expect(await world.browser()('declineInvitation', { token: first })).toEqual(UNUSABLE)
    expect(await world.browser()('seeInvitation', { token: first })).toEqual(UNUSABLE)

    const second = await arjunInvitesPaati(world, asked)
    expect(must(await world.browser()('seeInvitation', { token: second })).name).toBe(PAATI.name)
  })
})
