import { beforeEach, describe, expect, it } from 'vitest'
import { asPrinted, daysPassIn, everything } from '../support/housekeeping'
import { signsInWithSupabase, SUPABASE, SUPABASE_TOKEN } from '../support/supabase'
import type { OurSignIn } from '../support/supabase'

const PAATI = { email: 'paati@example.com', password: 'coffee-at-dawn' }
const NEW_PASSWORD = 'jasmine-by-the-well'
const FILES = { stored: new Set<string>() } as never

describe('signing in with Supabase', () => {
  let our: OurSignIn
  beforeEach(async () => {
    our = await signsInWithSupabase()
  })
  const signUp = async () => {
    const made = await our.signIn.signUp(PAATI)
    expect(made).not.toBeNull()
    return made ?? { loginId: '', sessionToken: '' }
  }
  const again = async (password = PAATI.password) => our.signIn.signIn({ ...PAATI, password })
  const whatWeKeep = async () => JSON.stringify(await everything({ db: our.db, files: FILES }))
  function addCousins(count: number): void {
    for (let i = 0; i < count; i++) {
      our.supabase.logins.push({ id: crypto.randomUUID(), email: `cousin${String(i)}@example.com`, password: 'x' })
    }
  }
  const resetToken = () => our.resets.at(-1)?.linkUrl.split('#')[1] ?? ''

  it('makes a login once, opens a session of our own, and knows who that is', async () => {
    const { loginId, sessionToken } = await signUp()
    expect(our.supabase.logins).toMatchObject([{ id: loginId, ...PAATI }])
    expect(await our.signIn.loginFor(sessionToken)).toEqual({ loginId })
    expect(await our.signIn.signUp({ ...PAATI, password: 'somebody-else' })).toBeNull()

    const second = await again()
    expect(second?.loginId).toBe(loginId)
    expect(second?.sessionToken).not.toBe(sessionToken)
    expect(await our.signIn.emailOf(loginId)).toBe(PAATI.email)
    for (const password of ['wrong-password', NEW_PASSWORD]) expect(await again(password)).toBeNull()
    expect(await our.signIn.signIn({ ...PAATI, email: 'nobody@example.com' })).toBeNull()
    for (const token of ['', 'made-up', loginId, SUPABASE_TOKEN]) expect(await our.signIn.loginFor(token)).toBeNull()
  })

  it('gives out only a long token that says nothing, and keeps only what it cannot be made from', async () => {
    const tokens = [(await signUp()).sessionToken, (await again())?.sessionToken ?? '']
    for (const token of tokens) expect(token).toMatch(/^[\w-]{32,}$/)
    await our.signIn.sendPasswordReset(PAATI.email)
    const kept = await whatWeKeep()
    for (const secret of [...tokens, resetToken(), PAATI.password, PAATI.email, SUPABASE_TOKEN]) {
      expect(secret).not.toBe('')
      expect(kept).not.toContain(secret)
    }
  })

  it('ends one session at once, or all of them, without asking Supabase', async () => {
    const { loginId, sessionToken: phone } = await signUp()
    const laptop = (await again())?.sessionToken ?? ''
    const before = our.supabase.asked.length
    await our.signIn.endSession(phone)
    expect(await our.signIn.loginFor(phone)).toBeNull()
    expect(await our.signIn.loginFor(laptop)).toEqual({ loginId })
    // Every request a family makes asks this, so it can't wait for somebody else.
    expect(our.supabase.asked.length).toBe(before)

    await our.signIn.sendPasswordReset(PAATI.email)
    await our.signIn.removeLogin(loginId)
    expect(await our.signIn.loginFor(laptop)).toBeNull()
    expect(our.supabase.logins).toEqual([])
    expect(await whatWeKeep()).not.toContain(loginId)
    // Tried again after an answer that got lost, it is simply done.
    await our.signIn.removeLogin(loginId)
    await signUp()
  })

  it('asks for the password again without opening anything', async () => {
    const { loginId } = await signUp()
    const before = await whatWeKeep()
    expect(await our.signIn.prove(loginId, { password: PAATI.password })).toEqual({ email: PAATI.email })
    for (const proof of [{ password: NEW_PASSWORD }, { email: PAATI.email }, { password: PAATI.email }, {}]) {
      expect(await our.signIn.prove(loginId, proof)).toBeNull()
    }
    expect(await our.signIn.prove(crypto.randomUUID(), { password: PAATI.password })).toBeNull()
    expect(await whatWeKeep()).toBe(before)
  })

  it('removes every login when everything is wiped, however many there are', async () => {
    const { loginId, sessionToken } = await signUp()
    await our.signIn.sendPasswordReset(PAATI.email)
    addCousins(120)
    await our.signIn.removeEveryLogin()
    expect(our.supabase.logins).toEqual([])
    expect(await our.signIn.loginFor(sessionToken)).toBeNull()
    expect(await whatWeKeep()).not.toContain(loginId)
  })

  it('ends a session by itself after 90 days, as its cookie does', async () => {
    const { loginId, sessionToken } = await signUp()
    await daysPassIn(our.db, 80)
    expect(await our.signIn.loginFor(sessionToken)).toEqual({ loginId })
    await daysPassIn(our.db, 11)
    expect(await our.signIn.loginFor(sessionToken)).toBeNull()
  })

  it('ends every session even when Supabase cannot remove the login', async () => {
    const { loginId, sessionToken } = await signUp()
    our.supabase.answer = () => new Response(null, { status: 503 })
    await expect(our.signIn.removeLogin(loginId)).rejects.toThrow()
    expect(await our.signIn.loginFor(sessionToken)).toBeNull()
  })

  it('leaves no login behind when the session could not be saved', async () => {
    const works = { ...our.database }
    const full = () => Promise.reject(new Error('The database is full'))
    Object.assign(our.database, {
      query: (sql: string, params?: unknown[]) => (/^\s*insert/i.test(sql) ? full() : works.query(sql, params)),
      transaction: full,
    })
    await expect(our.signIn.signUp(PAATI)).rejects.toThrow()
    Object.assign(our.database, works)
    // Otherwise she would be told for ever that she already has an account.
    expect(our.supabase.logins).toEqual([])
  })

  describe('choosing a new password', () => {
    it('sends one link of our own, which works once and ends every session', async () => {
      const { sessionToken } = await signUp()
      await our.signIn.sendPasswordReset(PAATI.email)
      expect(our.resets).toHaveLength(1)
      expect(our.resets[0]).toMatchObject({ to: PAATI.email })
      expect(our.resets[0]?.linkUrl).toMatch(/^https:\/\/[^/]*\/reset-password#[\w-]{32,}$/)
      expect(our.resets[0]?.linkUrl).not.toContain(SUPABASE_TOKEN)

      const choice = { token: resetToken(), password: NEW_PASSWORD }
      const both = await Promise.all([
        our.signIn.finishPasswordReset(choice),
        our.signIn.finishPasswordReset({ ...choice, password: 'somebody-was-quicker' }),
      ])
      expect(both.filter(Boolean)).toHaveLength(1)
      expect(await our.signIn.loginFor(sessionToken)).toBeNull()
      expect(await again()).toBeNull()
      expect(await our.signIn.finishPasswordReset(choice)).toBe(false)
      expect(await again(both[0] ? NEW_PASSWORD : 'somebody-was-quicker')).not.toBeNull()
    })

    it('makes every older link useless too, and ends after an hour', async () => {
      await signUp()
      await our.signIn.sendPasswordReset(PAATI.email)
      const older = resetToken()
      await our.signIn.sendPasswordReset(PAATI.email)
      expect(await our.signIn.finishPasswordReset({ token: resetToken(), password: NEW_PASSWORD })).toBe(true)
      expect(await our.signIn.finishPasswordReset({ token: older, password: 'from-an-old-email' })).toBe(false)

      await our.signIn.sendPasswordReset(PAATI.email)
      await daysPassIn(our.db, 1)
      expect(await our.signIn.finishPasswordReset({ token: resetToken(), password: 'much-too-late' })).toBe(false)
      expect(await again(NEW_PASSWORD)).not.toBeNull()
    })

    it('is quiet about an email nobody has, and finds one among many', async () => {
      addCousins(120)
      await signUp()
      await our.signIn.sendPasswordReset('nobody@example.com')
      expect(our.resets).toEqual([])
      await our.signIn.sendPasswordReset(PAATI.email)
      expect(our.resets).toHaveLength(1)
    })

    it('can be tried again with the same link when Supabase was down', async () => {
      const { loginId, sessionToken } = await signUp()
      await our.signIn.sendPasswordReset(PAATI.email)
      const choice = { token: resetToken(), password: NEW_PASSWORD }
      our.supabase.answer = () => new Response(null, { status: 503 })
      await expect(our.signIn.finishPasswordReset(choice)).rejects.toThrow()
      expect(await our.signIn.loginFor(sessionToken)).toEqual({ loginId })
      our.supabase.answer = null
      expect(await our.signIn.finishPasswordReset(choice)).toBe(true)
    })

    it('never lets Supabase write to anybody', async () => {
      await signUp()
      await our.signIn.sendPasswordReset(PAATI.email)
      const quiet = /^(?:POST \/token\?|(?:GET|POST|PUT|DELETE) \/admin\/(?:users|generate_link)|POST \/logout)/
      for (const asked of our.supabase.asked) expect(asked).toMatch(quiet)
    })
  })

  it.each<[string, () => Response | Promise<Response>]>([
    ['is down', () => new Response(`Down for ${PAATI.email}`, { status: 503 })],
    [
      'has had enough of us',
      () => Response.json({ error_code: 'over_request_rate_limit', msg: PAATI.email }, { status: 429 }),
    ],
    [
      'refuses our key',
      () => Response.json({ error_code: 'no_authorization', msg: SUPABASE.secretKey }, { status: 401 }),
    ],
    ['says something else', () => new Response('<html>')],
    ['cannot be reached', () => Promise.reject(new TypeError(`fetch failed ${SUPABASE.url} ${PAATI.email}`))],
  ])('never says a password is wrong when Supabase %s', async (_what, answer) => {
    const { loginId } = await signUp()
    our.supabase.answer = answer
    for (const work of [
      () => again(),
      () => our.signIn.signUp({ ...PAATI, email: 'thatha@example.com' }),
      () => our.signIn.emailOf(loginId),
      () => our.signIn.prove(loginId, { password: PAATI.password }),
      () => our.signIn.sendPasswordReset(PAATI.email),
    ]) {
      const error: unknown = await work().then(
        () => null,
        (reason: unknown) => reason,
      )
      expect(error).toBeInstanceOf(Error)
      const shown = asPrinted(error)
      for (const word of [PAATI.email, PAATI.password, 'thatha', loginId, SUPABASE.secretKey, 'madeupproject']) {
        expect(shown).not.toContain(word)
      }
    }
  })
})
