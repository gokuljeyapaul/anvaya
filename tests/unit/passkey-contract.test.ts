import { contract, ERROR_STATUS } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'

const all = new Map(Object.entries<Endpoint>(contract))
const anyone = { who: 'anyone' }
const signedIn = { who: 'signed_in' }
const A_PROOF = { password: 'coffee-before-dawn' }

const PASSKEYS = [
  ['startPasskeyAccount', 'POST', '/accounts/passkey', anyone],
  ['finishPasskeyAccount', 'POST', '/accounts/passkey/finish', anyone],
  ['startPasskeySignIn', 'POST', '/sessions/passkey', anyone],
  ['finishPasskeySignIn', 'POST', '/sessions/passkey/finish', anyone],
  ['startPasskeyJoin', 'POST', '/invitations/join/passkey', anyone],
  ['finishPasskeyJoin', 'POST', '/invitations/join/passkey/finish', anyone],
  ['startRecovery', 'POST', '/recoveries', anyone],
  ['finishRecovery', 'POST', '/recoveries/finish', anyone],
  ['startProof', 'POST', '/me/proofs', signedIn],
  ['seeWaysIn', 'GET', '/me/ways-in', signedIn],
  ['startPasskey', 'POST', '/me/passkeys', signedIn],
  ['finishPasskey', 'POST', '/me/passkeys/finish', signedIn],
  ['removePasskey', 'DELETE', '/me/passkeys/:passkeyId', signedIn],
  ['addPassword', 'PUT', '/me/password', signedIn],
  ['newRecoveryCode', 'POST', '/me/recovery-codes', signedIn],
] as const

/** What the contract makes of an input. A missing endpoint fails here, and not somewhere inside. */
function accepts(name: string, input: object): boolean {
  expect([...all.keys()], 'the contract').toContain(name)
  return all.get(name)?.input.safeParse(input).success ?? false
}

describe('the contract for passkeys', () => {
  it.each(PASSKEYS)('offers %s as %s %s', (name, method, path, access) => {
    expect(all.get(name)).toMatchObject({ method, path, access })
  })

  it.each(['startPasskey', 'removePasskey', 'addPassword', 'newRecoveryCode'])('%s needs a proof', (name) => {
    const rest = { passkeyId: crypto.randomUUID(), email: 'meera@example.com', password: 'coffee-before-dawn' }
    expect(accepts(name, { ...rest, proof: A_PROOF })).toBe(true)
    // An email is known to the whole family, so it proves nothing here.
    for (const proof of [undefined, {}, true, { email: 'meera@example.com' }]) {
      expect(accepts(name, { ...rest, proof })).toBe(false)
    }
  })

  it('asks a proof for one named change at a time', () => {
    for (const change of ['add_passkey', 'remove_passkey', 'add_password', 'new_recovery_code', 'close_account']) {
      expect(accepts('startProof', { for: change })).toBe(true)
    }
    for (const wrong of [{}, { for: 'anything' }, { for: 'sign_in' }]) expect(accepts('startProof', wrong)).toBe(false)
  })

  it('invites somebody new without an email, but nobody who is here already', () => {
    const circleId = crypto.randomUUID()
    const newcomer = { kind: 'new', name: 'Kamala', callName: 'Paati', language: 'ta-IN' }
    const here = { kind: 'already_here', personId: crypto.randomUUID() }
    expect(accepts('invite', { circleId, who: newcomer })).toBe(true)
    expect(accepts('invite', { circleId, who: newcomer, email: 'paati@example.com' })).toBe(true)
    expect(accepts('invite', { circleId, who: here, email: 'appa@example.com' })).toBe(true)
    // Whoever holds this link would become them, and read what others told them. See SPEC.md, still to decide.
    expect(accepts('invite', { circleId, who: here })).toBe(false)
  })

  it('says that a last way in can’t be removed as a conflict, and not a mistake', () => {
    expect(ERROR_STATUS).toMatchObject({ last_way_in: 409 })
  })
})
