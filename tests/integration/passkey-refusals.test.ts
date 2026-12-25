import { beforeEach, describe, expect, it, vi } from 'vitest'
import { asPrinted, everythingAndTries } from '../support/housekeeping'
import { must } from '../support/people'
import {
  finishAccount,
  finishSignIn,
  passkeyPerson,
  signInWith,
  SIGNED_OUT,
  startAccount,
  startSignIn,
  WRONG,
} from '../support/passkeys'
import type { PasskeyPerson } from '../support/passkeys'
import { firstOn, newPhone, SITE_ID } from '../support/software-passkey'
import type { Trick } from '../support/software-passkey'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

vi.setConfig({ testTimeout: 30_000 })

const ELSEWHERE: [string, Trick][] = [
  ['another website', { origin: 'https://evil.test' }],
  ['a neighbour on the same domain', { origin: `https://other.${SITE_ID}` }],
  ['our address without encryption', { origin: `http://${SITE_ID}` }],
  ['our address at another port', { origin: `https://${SITE_ID}:8443` }],
  ['an address that only begins like ours', { origin: `https://${SITE_ID}.evil.test` }],
  ['a passkey for another site', { siteId: 'evil.test' }],
  ['our page inside somebody else’s', { crossOrigin: true }],
  ['a phone that never checked who holds it', { verified: false }],
]

describe('signing in is refused', () => {
  let world: World
  let meera: PasskeyPerson

  beforeEach(async () => {
    world = await createWorld()
    meera = await passkeyPerson(world, 'Meera')
  })

  /** Nobody gets in, nothing is said about why, and it is an ordinary refusal and not a crash. */
  async function isRefused(attempt: (call: ReturnType<World['browser']>) => Promise<unknown>): Promise<void> {
    const call = world.browser()
    expect(await attempt(call)).toEqual(WRONG)
    expect(await atHome(call)).toEqual(SIGNED_OUT)
    expect(world.problems).toEqual([])
    must(await signInWith(world.browser(), meera.phone))
  }

  it.each(ELSEWHERE)('from %s', async (_what, trick) => {
    await isRefused((call) => signInWith(call, meera.phone, trick))
  })

  it.each(['signature', 'authenticatorData', 'clientDataJSON'] as const)('with a changed %s', async (change) => {
    await isRefused((call) => signInWith(call, meera.phone, { change }))
  })

  it('with an answer that was meant for making a passkey', async () => {
    await isRefused((call) => signInWith(call, meera.phone, { type: 'webauthn.create' }))
  })

  it('with a challenge we never gave', async () => {
    const challenge = Buffer.alloc(32, 'made up').toString('base64url')
    await isRefused((call) => signInWith(call, meera.phone, { challenge }))
  })

  it('with a stranger’s passkey, in the same words as with a wrong signature', async () => {
    const stranger = newPhone()
    const { options } = must(await startAccount(world.browser(), 'Nobody'))
    // Made, but never given to us.
    await stranger.create(options)
    await isRefused((call) => signInWith(call, stranger))
  })

  it('when a stranger signs, but says it was her passkey', async () => {
    const kamala = await passkeyPerson(world, 'Kamala')
    await isRefused((call) => signInWith(call, meera.phone, { signWith: firstOn(kamala.phone).key }))
  })

  it('when what is sent is no passkey at all', async () => {
    const { options } = must(await startSignIn(world.browser()))
    const real = await meera.phone.get(options)
    const nonsense = [
      { ...real, response: { ...real.response, clientDataJSON: '' } },
      { ...real, response: { ...real.response, clientDataJSON: Buffer.from('null').toString('base64url') } },
      { ...real, response: { ...real.response, authenticatorData: 'AAAA' } },
      { ...real, response: { ...real.response, signature: '%%%' } },
      { ...real, response: {} },
      { ...real, id: 'x'.repeat(5000) },
      {},
    ]
    for (const passkey of nonsense) {
      const refused = await finishSignIn(world.browser(), passkey as typeof real)
      expect(refused.ok).toBe(false)
      expect(['wrong_credentials', 'invalid_request']).toContain(refused.ok ? '' : refused.error)
    }
    expect(world.problems).toEqual([])
  })
})

describe('making an account is refused', () => {
  it.each(ELSEWHERE)('from %s', async (_what, trick) => {
    const world = await createWorld()
    const [call, phone] = [world.browser(), newPhone()]
    const { options } = must(await startAccount(call, 'Meera'))
    expect(await finishAccount(call, 'Meera', await phone.create(options, trick))).toEqual(WRONG)
    expect((await world.db.query('select 1 from person')).rows).toEqual([])
    expect(await atHome(call)).toEqual(SIGNED_OUT)
    expect(world.problems).toEqual([])
  })

  it('with a passkey that already belongs to somebody', async () => {
    const world = await createWorld()
    const { phone, id } = await passkeyPerson(world, 'Meera')
    const [call, copy] = [world.browser(), newPhone()]
    const { options } = must(await startAccount(call, 'Kamala'))
    const answer = await copy.create(options)
    const kept = async () => (await world.db.query('select 1 from passkey_challenge')).rows.length
    const before = await kept()
    const [hers, made] = [firstOn(phone), firstOn(copy)]
    // The same number inside, with a key of their own.
    const bytes = Buffer.from(String(answer.response.attestationObject), 'base64url')
    bytes.set(Buffer.from(hers.id, 'base64url'), bytes.indexOf(Buffer.from(made.id, 'base64url')))
    const attestationObject = bytes.toString('base64url')
    const passkey = { ...answer, id: hers.id, rawId: hers.id, response: { ...answer.response, attestationObject } }
    expect(await finishAccount(call, 'Kamala', passkey)).toEqual(WRONG)
    // Such a try isn't counted anywhere, so it may leave nothing behind.
    expect(await kept()).toBe(before)
    expect(must(await signInWith(world.browser(), phone)).id).toBe(id)
    expect((await world.db.query('select 1 from person')).rows).toHaveLength(1)
    expect(world.problems).toEqual([])
  })
})

it('nothing about a passkey is written into a report, and only its public half is kept', async () => {
  const world = await createWorld()
  const { phone, recoveryCode } = await passkeyPerson(world, 'Meera')
  const call = world.browser()
  const { options } = must(await startSignIn(call))
  const answer = await phone.get(options)
  world.beforeQuery = () => {
    throw new Error('The database is away')
  }
  expect(await finishSignIn(call, answer)).toEqual({ ok: false, error: 'internal' })
  world.beforeQuery = () => undefined
  const reported = asPrinted(world.problems)
  const kept = JSON.stringify(await everythingAndTries(world))
  const { d: secretHalf = '' } = await crypto.subtle.exportKey('jwk', firstOn(phone).key)
  expect(secretHalf).not.toBe('')
  for (const secret of [options.challenge, recoveryCode, secretHalf, world.cookieOf(call) || 'no cookie']) {
    expect(reported).not.toContain(secret)
    expect(kept).not.toContain(secret)
  }
  expect(reported).not.toContain(answer.id)
})
