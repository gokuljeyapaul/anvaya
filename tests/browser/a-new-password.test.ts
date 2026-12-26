import { expect, it } from 'vitest'
import { ARJUN, arjunStartsACircle } from '../support/people'
import { signsIn } from './support/play'
import { playsWithTwoPhones } from './support/two-phones'

const played = playsWithTwoPhones('new-password')
const NEW = 'mango-tree-12'

it('Arjun has forgotten his password, and chooses a new one with the link from an email', async () => {
  const { origin, local, arjun, other, told, printed } = played()
  await arjunStartsACircle(local)
  await signsIn({ origin, arjun: other })

  await arjun.open(`${origin}/`)
  await arjun.taps('sign-in.forgotten')
  await arjun.types('forgotten.email', ARJUN.email)
  await told('Arjun', 'has forgotten his password')
  await arjun.taps('forgotten.send')
  expect(await arjun.says('forgotten.sent')).toContain('If there is an account')
  await told('Arjun', 'is told to look at his email')

  const link = () => /\/reset-password#[\w-]+/.exec(printed())?.[0]
  await expect.poll(link, { timeout: 10_000 }).toBeTruthy()
  await arjun.open(`${origin}${String(link())}`)
  await arjun.types('new-password.words', NEW)
  expect(await arjun.tab.run('location.hash')).toBe('')
  await told('Arjun', 'chooses a new one')
  await arjun.taps('new-password.save')
  await arjun.sees('new-password.done')
  await told('Arjun', 'can sign in with it')
  await arjun.taps('new-password.done')
  await arjun.types('sign-in.email', ARJUN.email)
  await arjun.types('sign-in.password', NEW)
  await arjun.taps('sign-in.go')
  await arjun.sees('me.open')

  // The other phone is out, and the link is used up.
  await other.open(`${origin}/`)
  await other.sees('sign-in.go')
  await other.open(`${origin}${String(link())}`)
  await other.types('new-password.words', 'yet-another-one')
  await other.taps('new-password.save')
  await other.sees('new-password.unusable')
}, 180_000)
