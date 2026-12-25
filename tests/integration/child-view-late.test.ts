import { expect, it, vi } from 'vitest'
import type { SignedIn } from '../../api/src/integrations/ports'
import { handedOver, leaveView, openView, seeView } from '../support/children'
import { seeCircles } from '../support/home'
import { PASSWORD } from '../support/circles'
import { addPhone, finishSignIn, startSignIn } from '../support/passkeys'
import { must } from '../support/people'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

function gate() {
  const gates: (() => void)[] = []
  const opened = new Promise<void>((resolve) => gates.push(resolve))
  return { open: () => gates[0]?.(), opened }
}

/** Does its work at once, but what comes back waits until it is let go. */
function heldBack<Args extends unknown[], Back>(work: (...args: Args) => Promise<Back>) {
  const [reached, letGo] = [gate(), gate()]
  const slow = async (...args: Args) => {
    const back = await work(...args)
    reached.open()
    await letGo.opened
    return back
  }
  return { slow, isThere: reached.opened, go: letGo.open }
}

it.each(['a password', 'a passkey'])(
  'signing in with %s in another tab, and finishing late, doesn’t give the child the adult’s phone',
  async (how) => {
    const world = await createWorld()
    const { phone, child } = await handedOver(world)
    must(await leaveView(phone, { password: PASSWORD }))
    const { phone: key } = await addPhone(phone, 'My phone', { password: PASSWORD })
    const { options } = must(await startSignIn(phone))
    const passkey = await key.get(options)

    const opens = heldBack<[string], SignedIn>(world.signIn.openSession.bind(world.signIn))
    const checks = heldBack(world.signIn.signIn.bind(world.signIn))
    vi.spyOn(world.signIn, 'openSession').mockImplementation(opens.slow)
    vi.spyOn(world.signIn, 'signIn').mockImplementation(checks.slow)
    const isPasskey = how === 'a passkey'
    const held = isPasskey ? opens : checks
    const late = isPasskey
      ? finishSignIn(phone, passkey)
      : phone('signIn', { email: 'meera@example.com', password: PASSWORD })
    await held.isThere
    must(await openView(phone, child.id))
    must(await seeView(phone))
    held.go()
    await late
    expect((await seeCircles(phone)).ok, 'the phone opened the adult’s home').toBe(false)
  },
)
