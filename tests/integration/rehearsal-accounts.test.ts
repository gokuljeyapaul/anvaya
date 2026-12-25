import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watchTerminal } from '../support/local'
import { openProviders } from '../support/providers'
import type { Providers } from '../support/providers'

const SLOW = 30_000
const RAMAN = { email: 'raman@example.com', password: 'murukku-in-a-tin-1961' }
const open = openProviders()

describe('accounts on the build machine', () => {
  let home: Providers
  let printed: () => string

  beforeEach(async () => {
    printed = watchTerminal()
    home = await open({ DATABASE: 'memory', FILES: 'memory', SIGN_IN: 'rehearsal' })
  }, SLOW)
  afterEach(async () => {
    vi.restoreAllMocks()
    await home.close()
  })

  const signUp = async () => {
    const session = await home.signIn.signUp(RAMAN)
    if (!session) throw new Error('Raman could not sign up')
    return session
  }
  /** Asks for a new password, and gives back the token from the email. */
  const forgets = async () => {
    await home.signIn.sendPasswordReset(RAMAN.email)
    const token = [...printed().matchAll(/reset-password#([\w-]+)/g)].at(-1)?.[1]
    if (token === undefined) throw new Error('No reset was sent')
    return token
  }
  const resets = (token: string) => home.signIn.finishPasswordReset({ token, password: 'a-new-one-for-1962' })
  const later = (minutes: number) =>
    home.database.query(`update rehearsal.reset set expires_at = expires_at - $1::int * interval '1 minute'`, [minutes])

  it('keep no token as it was given out, so a copied database opens nothing', async () => {
    const { sessionToken } = await signUp()
    const token = await forgets()
    const tables = await home.database.query<{ name: string }>(
      `select tablename as name from pg_tables where schemaname = 'rehearsal'`,
    )
    expect(tables.length).toBeGreaterThan(0)
    const rows = await Promise.all(tables.map(({ name }) => home.database.query(`select * from rehearsal.${name}`)))
    for (const secret of [sessionToken, token, RAMAN.password]) expect(JSON.stringify(rows)).not.toContain(secret)
  })

  it('close every session and every other reset link once a new password is chosen', async () => {
    const thief = await signUp()
    const [older, newer] = [await forgets(), await forgets()]
    expect(older).not.toBe(newer)

    expect(await resets(newer)).toBe(true)
    expect(await home.signIn.loginFor(thief.sessionToken)).toBeNull()
    expect(await resets(older)).toBe(false)
    expect(await resets(newer)).toBe(false)
    expect(await home.signIn.signIn(RAMAN)).toBeNull()
  })

  it('refuse a reset link after its hour', async () => {
    await signUp()
    const late = await forgets()
    await later(61)
    expect(await resets(late)).toBe(false)
    expect(await home.signIn.signIn(RAMAN)).not.toBeNull()

    const inTime = await forgets()
    await later(59)
    expect(await resets(inTime)).toBe(true)
  })

  it('let nobody in from Google who did not start here', async () => {
    const { url } = await home.signIn.startGoogle()
    const state = new URL(url).searchParams.get('state') ?? ''
    for (const wrong of ['', `${state}x`]) {
      expect(await home.signIn.finishGoogle({ code: 'google@example.com', state: wrong })).toBeNull()
    }
    expect(await home.signIn.finishGoogle({ code: 'google@example.com', state })).not.toBeNull()
  })
})
