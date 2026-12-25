import { expect, it, vi } from 'vitest'
import { newPerson, PASSWORD } from '../support/circles'
import { must } from '../support/people'
import { TOO_MANY } from '../support/new-accounts'
import { startPasskey } from '../support/passkeys'
import { createStandInSupabase, signsInWithSupabase, SUPABASE } from '../support/supabase'
import { withSupabase } from '../support/with-supabase'
import { createSupabaseSignIn } from '../../api/src/integrations/supabase'

vi.setConfig({ testTimeout: 30_000 })

const MEERA = { email: 'meera@example.com', password: PASSWORD }
const tooMany = () => Response.json({ code: 429, error_code: 'over_request_rate_limit' }, { status: 429 })

it('when Supabase has had too many tries, whoever signs in or proves who they are hears so, and it is no try of theirs', async () => {
  const { world, supabase } = await withSupabase()
  const meera = await newPerson(world, 'Meera')
  supabase.answer = tooMany
  for (let n = 0; n < 12; n += 1) {
    expect(await world.browser()('signIn', MEERA)).toEqual(TOO_MANY)
    expect(await startPasskey(meera.call, { password: PASSWORD })).toEqual(TOO_MANY)
  }
  // Told to us as well, because a setting at Supabase may be missing.
  expect(world.problems.map((problem) => (problem as Error).name)).toContain('SupabaseTooManyTries')
  supabase.answer = null
  must(await world.browser()('signIn', MEERA))
  must(await startPasskey(meera.call, { password: PASSWORD }))
})

it('tells Supabase where a password was typed, and says nothing of a visitor who has no address', async () => {
  const { database } = await signsInWithSupabase()
  const supabase = createStandInSupabase()
  const from: (string | null)[] = []
  const send: typeof fetch = (input, init) => {
    const request = new Request(input, init)
    if (request.url.includes('/token')) from.push(request.headers.get('sb-forwarded-for'))
    return supabase.send(input, init)
  }
  const needs = {
    ...SUPABASE,
    db: database,
    send,
    webOrigin: 'https://anvaya.test',
    sendReset: () => Promise.resolve(),
  }
  const signIn = createSupabaseSignIn(needs)
  const { loginId } = (await signIn.signUp(MEERA)) ?? { loginId: '' }
  await signIn.signIn(MEERA, '198.51.100.7')
  await signIn.prove(loginId, PASSWORD, '2001:db8::7')
  await signIn.signIn(MEERA)
  expect(from).toEqual(['198.51.100.7', '2001:db8::7', null])
})
