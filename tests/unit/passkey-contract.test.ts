import { contract, ERROR_STATUS } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'

const all = new Map(Object.entries<Endpoint>(contract))
const anyone = { who: 'anyone' }
/** Whoever holds the invitation. It is told by the address, as they are nobody yet. */
const invited = {}
const signedIn = { who: 'signed_in' }
const A_PROOF = { password: 'coffee-before-dawn' }

const PASSKEYS = [
  ['startPasskeyAccount', 'POST', '/accounts/passkey/options', anyone],
  ['finishPasskeyAccount', 'POST', '/accounts/passkey', anyone],
  ['startPasskeySignIn', 'POST', '/sessions/passkey/options', anyone],
  ['finishPasskeySignIn', 'POST', '/sessions/passkey', anyone],
  ['startPasskeyJoin', 'POST', '/invitation/accounts/passkey/options', invited],
  ['finishPasskeyJoin', 'POST', '/invitation/accounts/passkey', invited],
  ['startRecovery', 'POST', '/recoveries/options', anyone],
  ['finishRecovery', 'POST', '/recoveries', anyone],
  ['startProof', 'POST', '/me/proofs', signedIn],
  ['seeWaysIn', 'GET', '/me/ways-in', signedIn],
  ['startPasskey', 'POST', '/me/passkeys/options', signedIn],
  ['finishPasskey', 'POST', '/me/passkeys', signedIn],
  ['removePasskey', 'POST', '/me/passkeys/:passkeyId/closure', signedIn],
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
    const changes = [
      'add_passkey',
      'remove_passkey',
      'add_password',
      'new_recovery_code',
      'close_account',
      'close_circle',
    ]
    for (const change of changes) expect(accepts('startProof', { for: change })).toBe(true)
    for (const wrong of [{}, { for: 'anything' }, { for: 'sign_in' }]) expect(accepts('startProof', wrong)).toBe(false)
  })

  it('takes a recovery code as a proof only for a new password, and that needs no email', () => {
    const [proof, passkeyId] = [{ recoveryCode: 'AAAA-AAAA-AAAA-AAAA-AAAA' }, crypto.randomUUID()]
    expect(accepts('addPassword', { password: 'coffee-before-dawn', proof })).toBe(true)
    for (const name of ['startPasskey', 'removePasskey', 'newRecoveryCode']) {
      expect(accepts(name, { passkeyId, proof }), name).toBe(false)
    }
    const circle = { circleId: crypto.randomUUID(), name: 'Raman family' }
    const both = { ...A_PROOF, passkey: {} }
    for (const [name, rest] of [
      ['closeCircle', circle],
      ['closeAccount', {}],
    ] as const) {
      expect(accepts(name, { ...rest, proof: A_PROOF }), name).toBe(true)
      for (const wrong of [{}, A_PROOF, { proof }, { proof: both }, { proof: { email: 'meera@example.com' } }]) {
        expect(accepts(name, { ...rest, ...wrong }), name).toBe(false)
      }
    }
  })

  it('invites somebody without an email, whether they are new or here already', () => {
    const circleId = crypto.randomUUID()
    const newcomer = { kind: 'new', name: 'Kamala', callName: 'Paati', language: 'ta-IN' }
    const here = { kind: 'already_here', personId: crypto.randomUUID() }
    expect(accepts('invite', { circleId, who: newcomer })).toBe(true)
    expect(accepts('invite', { circleId, who: newcomer, email: 'paati@example.com' })).toBe(true)
    expect(accepts('invite', { circleId, who: here, email: 'appa@example.com' })).toBe(true)
    expect(accepts('invite', { circleId, who: here })).toBe(true)
  })

  it('says that a last way in can’t be removed as a conflict, and not a mistake', () => {
    expect(ERROR_STATUS).toMatchObject({ last_way_in: 409 })
  })
})
