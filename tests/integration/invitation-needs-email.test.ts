import { expect, it, vi } from 'vitest'
import { invitationFor, invite, PASSWORD, send } from '../support/circles'
import { inviteByName } from '../support/passkeys'
import { arjunAsksAppa, must } from '../support/people'
import { createWorld } from '../support/world'
import { joins, seesInvitation } from '../support/invitations'

vi.setConfig({ testTimeout: 30_000 })

it('an invitation says whether whoever joins has to give an email, and never which one it was sent to', async () => {
  const world = await createWorld()
  const { arjun, circle, thread } = await arjunAsksAppa(world)
  const look = async (token: string) => must(await seesInvitation(world.browser(), token))

  must(await invite(arjun, circle, 'Meera'))
  const byEmail = await invitationFor(world, 'Meera')
  const seen = await look(byEmail)
  expect(seen).toMatchObject({ needsEmail: false })
  expect(JSON.stringify(seen)).not.toContain('meera@example.com')

  const who = { kind: 'already_here', personId: thread.tellerId }
  const { linkUrl } = must(await send<{ linkUrl: string }>(arjun, 'invite', { circleId: circle.id, who }))
  const tokens = [await inviteByName(arjun, circle, 'Kamala'), linkUrl.split('#')[1] ?? '']
  for (const token of tokens) expect(await look(token)).toMatchObject({ needsEmail: true })

  // What it says is what joining asks for.
  must(await joins(world.browser(), byEmail, { password: PASSWORD }))
  for (const [n, token] of tokens.entries()) {
    const login = { password: PASSWORD }
    expect(await joins(world.browser(), token, login)).toEqual({ ok: false, error: 'invalid_request' })
    must(await joins(world.browser(), token, { ...login, email: `new-${String(n)}@example.com` }))
  }
  expect(world.problems).toEqual([])
})
