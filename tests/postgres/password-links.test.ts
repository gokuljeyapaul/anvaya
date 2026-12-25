import { expect, it } from 'vitest'
import { newPerson, PASSWORD } from '../support/circles'
import { changePassword } from '../support/passkeys'
import { must } from '../support/people'
import { signsInOver } from '../support/supabase'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'

const database = realDatabase()
const PAATI = { email: 'paati@example.com', password: 'coffee-at-dawn' }

it('of several links for a new password used at the same moment, exactly one works', async () => {
  const { signIn, supabase, resets } = await signsInOver(database().port)
  await signIn.signUp(PAATI)
  for (let round = 0; round < 10; round += 1) {
    resets.length = 0
    for (let sent = 0; sent < 4; sent += 1) await signIn.sendPasswordReset(PAATI.email)
    const choices = resets.map(({ linkUrl }, i) => ({
      token: linkUrl.split('#')[1] ?? '',
      password: `round-${String(round)}-link-${String(i)}`,
    }))
    const worked = await Promise.all(choices.map((choice) => signIn.finishPasswordReset(choice)))
    expect(worked.filter(Boolean)).toHaveLength(1)
    // What they are told is what is so.
    expect(supabase.logins[0]?.password).toBe(choices[worked.indexOf(true)]?.password)
    for (const choice of choices) expect(await signIn.finishPasswordReset(choice)).toBe(false)
  }
}, 30_000)

it('a link and another password at the same moment never stand in each other’s way', async () => {
  await database().pool.query('truncate person, circle, guess cascade')
  const { port } = database()
  const { signIn, resets } = await signsInOver(port)
  const outside = createOutside({ port }, signIn)
  const server = outside.startServer()
  for (let round = 0; round < 10; round += 1) {
    const name = `Paati${String(round)}`
    const login = { email: `${name.toLowerCase()}@example.com`, password: PASSWORD }
    const { call } = await newPerson(server, name)
    for (let sent = 0; sent < 6; sent += 1) await signIn.sendPasswordReset(login.email)
    const token = resets.at(-1)?.linkUrl.split('#')[1] ?? ''
    const byLink = { token, password: 'chosen-with-a-link' }
    const [linked, changed] = await Promise.all([
      server.browser()('finishPasswordReset', byLink),
      changePassword(call, 'chosen-while-signed-in', { password: PASSWORD }),
    ])
    expect(linked.ok || changed.ok).toBe(true)
    // What they are told is what is so.
    const password = linked.ok ? byLink.password : 'chosen-while-signed-in'
    must(await server.browser()('signIn', { ...login, password }))
    expect((await server.browser()('finishPasswordReset', byLink)).ok).toBe(false)
  }
  await outside.settle()
  expect(outside.problems).toEqual([])
}, 30_000)
