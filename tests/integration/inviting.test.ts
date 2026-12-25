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
  appaIn,
  authorOf,
} from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { accepts, declines, joins, seesInvitation } from '../support/invitations'
import { atHome } from '../support/home'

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
    const who = { kind: 'already_here', personId: appaIn(asked.circle) } as const
    must(await asked.arjun('invite', { circleId: asked.circle.id, email: APPA_LOGIN.email, who }))
    await world.settle()
    return invitationToken(world)
  }

  it('lets someone who has an account accept, and stays signed in as themselves', async () => {
    const paati = world.browser()
    const me = must(await paati('signUp', { ...ARJUN, ...PAATI_LOGIN, name: 'Kamala' }))
    const token = await arjunInvitesPaati(world, asked)

    must(await accepts(paati, token))

    const { members } = must(await asked.arjun('seeCircle', { circleId: asked.circle.id }))
    expect(members).toContainEqual(expect.objectContaining({ id: me.id, callName: 'Paati' }))
    expect(must(await atHome(paati)).circles).toHaveLength(1)
    expect(await accepts(paati, token)).toEqual(UNUSABLE)
  })

  it('gives someone who already has an account the stories they told before', async () => {
    const appa = world.browser()
    const me = must(await appa('signUp', { ...ARJUN, ...APPA_LOGIN, name: 'Raman' }))
    const story = await storyIn(asked)

    must(await accepts(appa, await inviteAppa()))

    expect(await storyIn(asked)).toMatchObject({ id: story.id, author: { personId: me.id } })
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
    const who = { kind: 'already_here', personId: appaIn(asked.circle) } as const
    must(await asked.arjun('invite', { circleId: asked.circle.id, email: ARJUN.email, who }))
    await world.settle()

    expect(await accepts(asked.arjun, invitationToken(world))).toEqual(UNUSABLE)
    expect(authorOf(await storyIn(asked)).personId).toBe(appaIn(asked.circle))
  })

  it('welcomes back someone who was removed', async () => {
    const paati = world.browser()
    const token = await arjunInvitesPaati(world, asked)
    const me = must(await joins(paati, token, { password: PAATI_LOGIN.password }))
    must(await asked.arjun('removeMember', { circleId: asked.circle.id, personId: me.id }))

    must(await accepts(paati, await arjunInvitesPaati(world, asked)))

    expect(must(await atHome(paati)).circles).toHaveLength(1)
  })

  it('needs a new invitation after a no', async () => {
    const first = await arjunInvitesPaati(world, asked)
    must(await declines(world.browser(), first))
    expect(await declines(world.browser(), first)).toEqual(UNUSABLE)
    expect(await seesInvitation(world.browser(), first)).toEqual(UNUSABLE)

    const second = await arjunInvitesPaati(world, asked)
    expect(must(await seesInvitation(world.browser(), second)).name).toBe(PAATI.name)
  })
})
