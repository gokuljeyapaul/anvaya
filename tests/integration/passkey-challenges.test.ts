import { beforeEach, describe, expect, it, vi } from 'vitest'
import { startAlone } from '../support/circles'
import { daysPassIn, everythingAndTries } from '../support/housekeeping'
import { must } from '../support/people'
import {
  addPassword,
  closeWithPasskey,
  finishAccount,
  finishJoin,
  finishPasskey,
  finishRecovery,
  finishSignIn,
  inviteByName,
  minutesPass,
  passkeyPerson,
  proofBy,
  signInWith,
  startAccount,
  startJoin,
  startPasskey,
  startProof,
  startRecovery,
  startSignIn,
  WRONG,
} from '../support/passkeys'
import type { Change, PasskeyPerson } from '../support/passkeys'
import { newPhone } from '../support/software-passkey'
import type { PasskeyAnswer } from '../support/software-passkey'
import { createWorld } from '../support/world'
import type { World } from '../support/world'
import { atHome } from '../support/home'

vi.setConfig({ testTimeout: 30_000 })

const NOBODY = { id: 'bWU', name: 'Nobody', displayName: '' }
const ES256 = { type: 'public-key', alg: -7 }

describe('a challenge', () => {
  let world: World
  let meera: PasskeyPerson

  beforeEach(async () => {
    world = await createWorld()
    meera = await passkeyPerson(world, 'Meera')
  })

  const answered = async (minutes: number) => {
    const { options } = must(await startSignIn(world.browser()))
    await minutesPass(world, minutes)
    return finishSignIn(world.browser(), await meera.phone.get(options))
  }

  it('is good for 5 minutes', async () => {
    expect((await answered(4.8)).ok).toBe(true)
    expect(await answered(5.1)).toEqual(WRONG)
    expect(world.problems).toEqual([])
  })

  it('works once: the same answer sent again opens nothing', async () => {
    const { options } = must(await startSignIn(world.browser()))
    const answer = await meera.phone.get(options)
    must(await finishSignIn(world.browser(), answer))
    const thief = world.browser()
    expect(await finishSignIn(thief, answer)).toEqual(WRONG)
    expect(await finishSignIn(thief, await meera.phone.get(options))).toEqual(WRONG)
    expect(world.cookieOf(thief)).toBe('')
  })

  it('is not kept until it is answered rightly, so nobody can fill the database with them', async () => {
    const kept = async () => (await world.db.query('select 1 from passkey_challenge')).rows.length
    const before = await kept()
    const { options } = must(await startSignIn(world.browser()))
    must(await startAccount(world.browser(), 'Diya'))
    must(await startProof(meera.call, 'add_passkey'))
    for (const trick of [{ change: 'signature' }, { verified: false }, { origin: 'https://evil.test' }] as const) {
      expect(await finishSignIn(world.browser(), await meera.phone.get(options, trick))).toEqual(WRONG)
    }
    // A real passkey, that nobody here has.
    const stranger = newPhone()
    await stranger.create({ ...options, rp: { name: 'Anvaya' }, user: NOBODY, pubKeyCredParams: [ES256] })
    expect(await finishSignIn(world.browser(), await stranger.get(options))).toEqual(WRONG)
    expect(await kept()).toBe(before)
  })

  it('is known by our own signature, so none can be made up or changed', async () => {
    const { options } = must(await startSignIn(world.browser()))
    const bytes = Buffer.from(options.challenge, 'base64url')
    const others = Array.from(bytes, (_byte, at) => {
      const other = Buffer.from(bytes)
      other.writeUInt8(other.readUInt8(at) ^ 1, at)
      return other.toString('base64url')
    })
    const elsewhere = await createWorld({ db: world.db, linkSecret: Buffer.alloc(32, 'jasmine').toString('base64') })
    others.push(must(await startSignIn(elsewhere.browser())).options.challenge, 'bWFkZSB1cA')
    for (const challenge of others) {
      expect(await finishSignIn(world.browser(), await meera.phone.get({ ...options, challenge }))).toEqual(WRONG)
    }
    must(await finishSignIn(world.browser(), await meera.phone.get(options)))
    expect(world.problems).toEqual([])
  })

  it('that was answered is kept only as a fingerprint, like every other secret', async () => {
    const { options } = must(await startSignIn(world.browser()))
    must(await finishSignIn(world.browser(), await meera.phone.get(options)))
    const kept = JSON.stringify(await everythingAndTries(world))
    expect(kept).not.toContain(options.challenge)
    expect(kept).not.toContain(Buffer.from(options.challenge, 'base64url').toString('hex'))
    const { rows } = await world.db.query<Record<string, unknown>>('select * from passkey_challenge')
    expect(rows.length).toBeGreaterThan(0)
    for (const { challenge_hash: hash, ...rest } of rows) {
      expect(hash).toMatch(/^[0-9a-f]{64}$/)
      expect(Object.keys(rest)).toEqual(['expires_at'])
    }
  })

  it('that was answered is cleared by the clean-up once it has ended', async () => {
    must(await signInWith(world.browser(), meera.phone))
    expect((await world.db.query('select 1 from passkey_challenge')).rows.length).toBeGreaterThan(0)
    await daysPassIn(world.db, 100)
    await world.cleanUp()
    expect((await world.db.query('select 1 from passkey_challenge')).rows).toEqual([])
  })
})

describe('a challenge is good only for what it was made for', () => {
  let world: World
  let meera: PasskeyPerson

  beforeEach(async () => {
    world = await createWorld()
    meera = await passkeyPerson(world, 'Meera')
  })

  it('making an account, joining, adding a passkey and recovering are four different things', async () => {
    const circle = must(await startAlone(meera.call, 'Our house'))
    const [token, other] = [
      await inviteByName(meera.call, circle, 'Kamala'),
      await inviteByName(meera.call, circle, 'Diya'),
    ]
    const starts = {
      account: async () => must(await startAccount(world.browser(), 'Kamala')).options,
      join: async () => must(await startJoin(world.browser(), token)).options,
      joinAsDiya: async () => must(await startJoin(world.browser(), other)).options,
      add: async () => must(await startPasskey(meera.call, await proofBy(meera, 'add_passkey'))).options,
      recover: async () => must(await startRecovery(world.browser(), meera.recoveryCode)).options,
    }
    const finishes = {
      account: (passkey: PasskeyAnswer) => finishAccount(world.browser(), 'Kamala', passkey),
      join: (passkey: PasskeyAnswer) => finishJoin(world.browser(), token, passkey),
      joinAsDiya: (passkey: PasskeyAnswer) => finishJoin(world.browser(), other, passkey),
      add: (passkey: PasskeyAnswer) => finishPasskey(meera.call, 'Mine', passkey),
      recover: (passkey: PasskeyAnswer) => finishRecovery(world.browser(), meera.recoveryCode, passkey),
    }
    const people = async () => (await world.db.query('select 1 from person')).rows.length
    const before = await people()
    for (const [made, start] of Object.entries(starts)) {
      for (const [used, finish] of Object.entries(finishes)) {
        if (made === used) continue
        expect([made, used, await finish(await newPhone().create(await start()))]).toEqual([made, used, WRONG])
      }
    }
    expect(await people()).toBe(before)
    // None of that used up a link or a code.
    must(await finishJoin(world.browser(), token, await newPhone().create(await starts.join())))
    expect(world.problems).toEqual([])
  })

  it('signing in and each kind of proof are different too', async () => {
    const { options: signIn } = must(await startSignIn(world.browser()))
    expect(await closeWithPasskey(meera.call, await meera.phone.get(signIn))).toEqual(WRONG)
    const others: Change[] = ['add_passkey', 'remove_passkey', 'add_password', 'new_recovery_code']
    for (const change of others) {
      const { passkey } = await proofBy(meera, change)
      expect(await closeWithPasskey(meera.call, passkey), change).toEqual(WRONG)
    }
    const { passkey: closing } = await proofBy(meera, 'close_account')
    expect(await finishSignIn(world.browser(), closing)).toEqual(WRONG)
    const login = { email: 'meera@example.com', password: 'coffee-before-dawn' }
    expect(await addPassword(meera.call, login, await proofBy(meera, 'close_account'))).toEqual(WRONG)
    must(await atHome(meera.call))
    expect(world.problems).toEqual([])
  })

  it('a proof belongs to one person, on both sides', async () => {
    const kamala = await passkeyPerson(world, 'Kamala')
    const { options } = must(await startProof(meera.call, 'close_account'))
    // Kamala's passkey is a good one, but it isn't Meera.
    expect(await closeWithPasskey(meera.call, await kamala.phone.get(options))).toEqual(WRONG)
    // And what Meera was asked can't be answered on Kamala's phone.
    const { options: again } = must(await startProof(meera.call, 'close_account'))
    expect(await closeWithPasskey(kamala.call, await kamala.phone.get(again))).toEqual(WRONG)
    for (const { call } of [meera, kamala]) must(await atHome(call))
  })

  it('a passkey can’t be added for somebody else by finishing what they started', async () => {
    const kamala = await passkeyPerson(world, 'Kamala')
    const { options } = must(await startPasskey(meera.call, await proofBy(meera, 'add_passkey')))
    const phone = newPhone()
    expect(await finishPasskey(kamala.call, 'Not mine', await phone.create(options))).toEqual(WRONG)
    expect(await signInWith(world.browser(), phone)).toEqual(WRONG)
  })
})
