import { expect, it } from 'vitest'
import { createChild } from '../support/children'
import { ARJUN, arjunStartsACircle, must } from '../support/people'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('back')

it('Arjun takes his phone back from his child with a passkey, and nobody else can', async () => {
  const { origin, local, arjun, told } = played()
  const { arjun: call, circle } = await arjunStartsACircle(local)
  const child = must(await createChild(call, circle))
  await signsIn({ origin, arjun })
  const { kept } = await arjun.tab.addPhone()
  await arjun.open(`${origin}/me/ways-in`)
  await arjun.taps('ways-in.add-passkey')
  await arjun.types('ways-in.proof', ARJUN.password)
  await arjun.taps('ways-in.save')
  await arjun.sees('ways-in.passkey')
  expect(await kept()).toBe(1)

  const givesIt = async () => {
    await arjun.open(`${origin}/children/${child.id}`)
    await arjun.taps('child.hand-over')
    await arjun.taps('view.open')
    await arjun.taps('view.leave')
    await arjun.sees('view.passkey')
  }
  await givesIt()
  await told('Arjun', 'is asked who he is')
  await arjun.taps('view.passkey')
  await arjun.sees('child.hand-over')
  await told('Arjun', 'has his phone back with his passkey')
  expect(must(await call('seeProfile', {})).name).toBe(ARJUN.name)

  // The child holds it, and it knows no face or finger that fits.
  await givesIt()
  await arjun.tab.removePhones()
  await arjun.tab.addPhone()
  await arjun.taps('view.passkey')
  await expect
    .poll(() => arjun.tab.run('document.body.innerText'), { timeout: 20_000 })
    .toContain('The passkey was not used')
  await told('Arjun', 'cannot get back without it')
  // Nothing has opened behind it, also not after loading it anew.
  await arjun.open(`${origin}/children`)
  await arjun.sees('view.leave')
  expect(await arjun.isThere('children.child')).toBe(false)
  await arjun.taps('view.leave')
  await arjun.types('view.password', ARJUN.password)
  await arjun.taps('view.yes-leave')
  await arjun.sees('children.child')
}, 120_000)
