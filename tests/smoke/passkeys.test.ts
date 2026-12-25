import { expect, it } from 'vitest'
import { startsLocally, watchTerminal } from '../support/local'
import { arjunStartsACircle, must } from '../support/people'
import { passkeyPerson, signInWith } from '../support/passkeys'
import { atHome } from '../support/home'

const start = startsLocally()

it('someone starts with a name and a passkey, and is still themselves after a restart', async () => {
  watchTerminal()
  const local = await start()
  await arjunStartsACircle(local)
  const here = { origin: 'http://localhost:5173' }
  const { call, phone, id } = await passkeyPerson(local, 'Kamala', here)
  await local.restart()
  expect(must(await atHome(call)).me.id).toBe(id)
  expect(must(await signInWith(local.browser(), phone, here)).id).toBe(id)
}, 30_000)
