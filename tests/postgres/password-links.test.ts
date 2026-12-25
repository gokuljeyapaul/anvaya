import { expect, it } from 'vitest'
import { signsInOver } from '../support/supabase'
import { realDatabase } from './support/database'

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
