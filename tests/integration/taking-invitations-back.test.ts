import type { Circle } from '@anvaya/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { invitationFor, invite, membersOf, newPerson, relativeIn, setRole, startAlone } from '../support/circles'
import { hoursPass, watchEvents } from '../support/events'
import { daysPassIn } from '../support/housekeeping'
import { declines, seesInvitation } from '../support/invitations'
import { seeInvitations, takeBackInvitation } from '../support/invited'
import { linkToPlace } from '../support/confirming'
import { inviteByName, UNUSABLE } from '../support/passkeys'
import { appaIn, arjunStartsACircle, must } from '../support/people'
import { createStandInResend, refusal, sendsWithResend } from '../support/resend'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }

let world: World
let arjun: Call
let circle: Circle
const start = async (chosen?: Parameters<typeof createWorld>[0]) => {
  world = await createWorld(chosen)
  ;({ arjun, circle } = await arjunStartsACircle(world))
}
beforeEach(() => start())

const invited = async (call = arjun) => must(await seeInvitations(call, circle)).items
const names = async () => (await invited()).map(({ name }) => name).toSorted()

it('only those who could still join are listed, each once', async () => {
  must(await invite(arjun, circle, 'Diya'))
  must(await invite(arjun, circle, 'Diya'))
  must(await invite(arjun, circle, 'Kavya'))
  await inviteByName(arjun, circle, 'Kamala')
  await linkToPlace(arjun, circle, appaIn(circle))
  expect(await names()).toEqual(['Diya', 'Kamala', 'Kavya', 'Raman'])
  // Nobody is put on the list by being in the circle, or in another one.
  const others = must(await startAlone(arjun, 'Others'))
  must(await invite(arjun, others, 'Suresh'))
  expect(await names()).toHaveLength(4)

  must(await declines(world.browser(), await invitationFor(world, 'Kavya')))
  expect(await names()).toEqual(['Diya', 'Kamala', 'Raman'])
  await daysPassIn(world.db, 8)
  expect(await names()).toEqual([])
})

it('nobody but a core member of this circle learns of one, or can end it', async () => {
  must(await invite(arjun, circle, 'Diya'))
  const [one] = await invited()
  const meera = await relativeIn(world, circle, 'Meera')
  const suresh = await newPerson(world, 'Suresh')
  const others = must(await startAlone(suresh.call, 'Others'))
  for (const { call } of [meera, suresh]) {
    expect(await seeInvitations(call, circle)).toEqual(HIDDEN)
    for (const id of [one?.id ?? '', crypto.randomUUID()]) {
      expect(await takeBackInvitation(call, circle, id)).toEqual(HIDDEN)
    }
  }
  // Nor through a circle of their own.
  expect(await takeBackInvitation(suresh.call, others, one?.id ?? '')).toEqual(HIDDEN)
  must(await seesInvitation(world.browser(), await invitationFor(world, 'Diya')))
})

it('once taken back it is gone, and somebody who was here already stays', async () => {
  const token = await linkToPlace(arjun, circle, appaIn(circle))
  const [one] = await invited()
  must(await takeBackInvitation(arjun, circle, one?.id ?? ''))
  expect(await takeBackInvitation(arjun, circle, one?.id ?? '')).toEqual(HIDDEN)
  expect(await seesInvitation(world.browser(), token)).toEqual(UNUSABLE)
  expect((await membersOf(arjun, circle)).map(({ name }) => name)).toContain('Raman')
  // And they can be asked again.
  must(await seesInvitation(world.browser(), await linkToPlace(arjun, circle, appaIn(circle))))
})

it('an email that hasn’t gone yet never goes', async () => {
  const resend = createStandInResend()
  await start({ email: await sendsWithResend(resend) })
  await watchEvents(world.db)
  resend.answer = refusal(503, 'service_unavailable')
  must(await invite(arjun, circle, 'Diya'))
  await world.settle()
  const [one] = await invited()
  must(await takeBackInvitation(arjun, circle, one?.id ?? ''))
  resend.answer = null
  const tries = resend.asked.length
  for (let hour = 0; hour < 3; hour += 1) {
    await hoursPass(world.db, 1, ['event'])
    await world.tick()
  }
  expect([resend.asked.length, resend.delivered]).toEqual([tries, []])
  expect(world.problems.length).toBeLessThanOrEqual(1)
})

it('whoever may no longer invite has nobody waiting', async () => {
  const meera = await relativeIn(world, circle, 'Meera')
  must(await setRole(arjun, circle, meera.id, 'core'))
  must(await invite(meera.call, circle, 'Diya'))
  expect(await names()).toEqual(['Diya'])
  must(await setRole(arjun, circle, meera.id, 'member'))
  expect(await names()).toEqual([])
})
