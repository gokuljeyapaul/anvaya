import { describe, expect, it, vi } from 'vitest'
import type { Circle } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { invite, newPerson, PASSWORD, send, startAlone } from '../support/circles'
import { everything } from '../support/housekeeping'
import { writeTo } from '../support/letters'
import { arjunStartsACircle, ask, invitationToken, must, QUESTION } from '../support/people'
import { linkTokenIn } from '../support/browser'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'
import { accepts, joins } from '../support/invitations'

vi.setConfig({ testTimeout: 30_000 })

const MEERA = { email: 'meera@example.com', name: 'Meera' }

/** What a core member is told after inviting Meera. */
const invites = (call: Call, circle: Pick<Circle, 'id'>) =>
  send<{ done: true; linkUrl: string | null }>(call, 'invite', {
    circleId: circle.id,
    email: MEERA.email,
    who: { kind: 'new', name: MEERA.name, callName: 'Meeru', language: 'ta-IN' },
  })

describe('while nobody sends email', () => {
  const quiet = () => createWorld({ email: null })

  it('whoever invites someone gets the link to pass on, once, and it works', async () => {
    const world = await quiet()
    const { arjun, circle } = await arjunStartsACircle(world)
    const invited = must(await invites(arjun, circle))
    expect(invited.linkUrl).toMatch(/^https:\/\/anvaya\.test\/join#[\w-]{32,}$/)
    const token = linkTokenIn(invited.linkUrl ?? '')

    // Nowhere else, for nobody else, and not a second time.
    expect(JSON.stringify(await everything(world))).not.toContain(token)
    const later = [must(await atHome(arjun)), must(await arjun('seeCircle', { circleId: circle.id }))]
    expect(JSON.stringify(later)).not.toContain(token)
    const meera = world.browser()
    must(await joins(meera, token, { password: PASSWORD }))
    expect(must(await atHome(meera)).circles.map(({ name }) => name)).toEqual([circle.name])
    expect(world.problems).toEqual([])
  })

  it('only a core member of that circle gets one', async () => {
    const world = await quiet()
    const { circle } = await arjunStartsACircle(world)
    const stranger = await newPerson(world, 'Kamala')
    expect(await invites(stranger.call, circle)).toEqual({ ok: false, error: 'not_found' })
    expect(await invites(world.browser(), circle)).toEqual({ ok: false, error: 'sign_in_required' })
  })

  it('a screen learns before whether a new password can come by email, so it never offers what isn’t there', async () => {
    const limits = async (world: World) => must(await world.browser()('seeLimits', {}))
    expect(await limits(await quiet())).not.toHaveProperty('newPasswordByEmail')
    expect(await limits(await createWorld())).toHaveProperty('newPasswordByEmail', true)
  })

  it('asking for a new password says it can’t be done here, the same for everybody', async () => {
    const world = await quiet()
    await newPerson(world, 'Meera')
    for (const email of [MEERA.email, 'nobody@example.com']) {
      const answer = await world.browser()('requestPasswordReset', { email })
      expect(answer, email).toEqual({ ok: false, error: 'not_ready' })
    }
    await world.settle()
    expect(world.signIn.resets).toEqual([])
    expect(world.problems).toEqual([])
  })

  it('nothing waits to be sent, so switching email on sends nothing old', async () => {
    const world = await quiet()
    const { arjun, circle } = await arjunStartsACircle(world)
    const token = linkTokenIn(must(await invites(arjun, circle)).linkUrl ?? '')
    const { id: tellerId } = must(await joins(world.browser(), token, { password: PASSWORD }))
    // With email on, each of these would send one.
    must(await ask(arjun, { circleId: circle.id, tellerId, question: QUESTION, withoutJoining: false }))
    must(await invite(arjun, circle, 'Kamala'))
    must(await writeTo(arjun, circle, { id: tellerId }, 'The mangoes came'))
    await world.browser()('requestPasswordReset', { email: 'arjun@example.com' })
    await world.settle()

    const later = await createWorld({ db: world.db, signIn: world.signIn })
    await later.tick()
    expect(later.email.sent).toEqual([])
    expect([...world.problems, ...later.problems]).toEqual([])
  })
})

it('the link is never in the answer when an email carries it', async () => {
  const world = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  const invited = must(await invites(arjun, circle))
  await world.settle()
  expect(invited).toEqual({ done: true, linkUrl: null })
  expect(JSON.stringify(invited)).not.toContain(invitationToken(world))
})

it('knowing the email an invitation went to is not enough: only its link opens a circle', async () => {
  const world: World = await createWorld()
  const { arjun, circle } = await arjunStartsACircle(world)
  must(await invites(arjun, circle))
  await world.settle()
  // Nobody has checked that this email is really theirs.
  const { call: someone } = await newPerson(world, 'Meera')
  const home = await atHome(someone)
  expect(must(home)).toMatchObject({ circles: [], news: [] })
  for (const word of [circle.name, 'invit', 'Arjun']) expect(JSON.stringify(home)).not.toContain(word)
  expect(await someone('seeCircle', { circleId: circle.id })).toEqual({ ok: false, error: 'not_found' })
  const guess = 'a'.repeat(invitationToken(world).length)
  expect(await accepts(someone, guess)).toEqual({ ok: false, error: 'link_unusable' })

  // Nor does a new circle of their own let them in.
  const own = must(await startAlone(someone, 'Another family'))
  expect(must(await atHome(someone)).circles.map(({ id }) => id)).toEqual([own.id])
  must(await accepts(someone, invitationToken(world)))
  expect(must(await atHome(someone)).circles).toHaveLength(2)
})
