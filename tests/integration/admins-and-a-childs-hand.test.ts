import { expect, it, vi } from 'vitest'
import { createChild, leaveView, openView, seeView } from '../support/children'
import { PASSWORD, startAlone } from '../support/circles'
import { everything } from '../support/housekeeping'
import { must } from '../support/people'
import { answerTo, everythingIn, expectNowhere, isForAdmins, REQUESTS } from '../support/requests'
import { admin, onlyCase, postOf, report, safeFamily, startAdmin } from '../support/safety'
import { writes } from '../support/timelines'

vi.setConfig({ testTimeout: 60_000 })
const OURS = Object.keys(REQUESTS).filter(isForAdmins)

/** The phone of an admin who is in. Each request is one that would work, so only the child's hand stands in its way. */
it('a phone in a child’s hand finds nothing where admins go, also an admin’s own, and nothing happens there', async () => {
  const family = await safeFamily()
  const { world, arjun, meera, circle } = family
  const { call } = await admin(world)
  const child = must(await createChild(call, must(await startAlone(call, 'Home'))))
  const [reported, other] = [await writes(arjun.call, 'Look', [circle]), await writes(arjun.call, 'Hello', [circle])]
  must(await report(meera.call, postOf(reported), 'child_sexual'))
  await world.settle()
  const { id: caseId, version } = await onlyCase(call)
  const proof = { password: PASSWORD }
  const said: Record<string, object> = {
    startAdmin: { proof },
    takeOrder: { order: postOf(other) },
    lookAtCase: { mayShowAChild: true },
    askWhoItIs: { because: 'police_report' },
    decideCase: { decision: 'open', version },
    shutDown: { of: 'account', for: 'now' },
    openAgain: { of: 'account' },
  }
  await world.settle()
  const adminsHave = async () => {
    const all = await everything(world)
    return ['admin_session', 'admin_case', 'admin_closure', 'admin_record', 'safety_check', 'person', 'files'].map(
      (name) => [name, all[name]],
    )
  }
  const before = await adminsHave()
  const wasOpen = world.cookiesOf(call)
  expect(wasOpen).toContain('__Host-admin=')
  must(await openView(call, child.id))
  expect(OURS).toHaveLength(11)
  const opened = wasOpen.split('; ').find((one) => one.startsWith('__Host-admin=')) ?? ''
  const cookies = [world.cookiesOf(call), wasOpen, opened, `${world.cookieOf(call)}; ${opened}`]
  for (const cookie of cookies) {
    // Whatever the phone still keeps, or somebody took from it before.
    const phone = { send: world.send, cookieOf: () => cookie }
    for (const name of OURS) await expectNowhere(phone, call, name, { caseId, ...said[name] })
  }
  await world.settle()
  expect(await adminsHave()).toEqual(before)
  must(await seeView(call))

  // It was nothing but the child's hand: the same requests work once the phone is back.
  must(await leaveView(call, proof))
  must(await startAdmin(call))
  const whole = { send: world.send, cookieOf: world.cookiesOf }
  const works = async (name: string) =>
    (await everythingIn(await answerTo(whole, call, name, { caseId, ...said[name] }))) as { status: number }
  for (const name of [...OURS.filter((one) => !['startAdmin', 'endAdmin'].includes(one)), 'endAdmin'])
    expect([name, (await works(name)).status]).toEqual([name, REQUESTS[name]?.gives])
  expect(world.problems).toEqual([])
})
