import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { arjunStartsACircle, must } from '../support/people'
import {
  addPhone,
  finishAccount,
  finishRecovery,
  finishSignIn,
  inviteByName,
  joinWithPasskey,
  passkeyPerson,
  proofBy,
  removePasskey,
  signInWith,
  startAccount,
  startPasskey,
  startRecovery,
  startSignIn,
  waysIn,
} from '../support/passkeys'
import { newPhone } from '../support/software-passkey'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()
const ROUNDS = 8
const AT_ONCE = 4
const times = <T>(count: number, work: (n: number) => T) => Array.from({ length: count }, (_, n) => work(n))

/** Every one of these is asked for again and again, because a race is lost only sometimes. */
describe('passkeys used twice at the same moment', () => {
  let outside: Outside
  let servers: Server[]
  const at = (n: number) => {
    const server = servers[n % servers.length]
    if (!server) throw new Error('No server was started')
    return server
  }

  beforeEach(async () => {
    await database().pool.query('truncate person, circle cascade')
    outside = createOutside(database())
    servers = [outside.startServer(), outside.startServer()]
  })
  afterEach(async () => {
    await outside.settle()
    expect(outside.problems).toEqual([])
  })
  const count = async (table: string) => (await database().pool.query(`select 1 from ${table}`)).rows.length

  it('one answer to a challenge signs in once', async () => {
    const { phone } = await passkeyPerson(at(0), 'Meera')
    for (let round = 0; round < ROUNDS; round += 1) {
      const { options } = must(await startSignIn(at(0).browser()))
      const answer = await phone.get(options)
      const all = await Promise.all(times(AT_ONCE, (n) => finishSignIn(at(n).browser(), answer)))
      expect(all.filter(({ ok }) => ok)).toHaveLength(1)
    }
  })

  it('one new passkey makes one person', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { options } = must(await startAccount(at(0).browser(), 'Meera'))
      const answer = await newPhone().create(options)
      const all = await Promise.all(times(AT_ONCE, (n) => finishAccount(at(n).browser(), 'Meera', answer)))
      expect(all.filter(({ ok }) => ok)).toHaveLength(1)
      expect(await count('person')).toBe(round + 1)
    }
  })

  it('one recovery code lets one phone in, and one new code comes of it', async () => {
    let { recoveryCode } = await passkeyPerson(at(0), 'Meera')
    for (let round = 0; round < ROUNDS; round += 1) {
      const answers = await Promise.all(
        times(AT_ONCE, async (n) => {
          const { options } = must(await startRecovery(at(n).browser(), recoveryCode))
          return newPhone().create(options)
        }),
      )
      const all = await Promise.all(answers.map((answer, n) => finishRecovery(at(n).browser(), recoveryCode, answer)))
      const worked = all.flatMap((one) => (one.ok ? [one.data] : []))
      expect(worked).toHaveLength(1)
      expect(await count('passkey')).toBe(round + 2)
      recoveryCode = worked[0]?.recoveryCode ?? ''
    }
    must(await startRecovery(at(0).browser(), recoveryCode))
  })

  it('one link lets one person join, and leaves nobody half made', async () => {
    const { arjun, circle } = await arjunStartsACircle(at(0))
    const before = await count('person')
    for (let round = 0; round < ROUNDS; round += 1) {
      const token = await inviteByName(arjun, circle, `Cousin ${String(round)}`)
      const all = await Promise.all(times(AT_ONCE, (n) => joinWithPasskey(at(n).browser(), token)))
      expect(all.filter(({ ok }) => ok)).toHaveLength(1)
      expect(await count('person')).toBe(before + round + 1)
      expect(await count('passkey')).toBe(round + 1)
    }
  })

  it('the last two passkeys are never both removed', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const one = await passkeyPerson(at(0), 'Meera')
      const { phone } = await addPhone(one.call, 'Tablet', await proofBy(one, 'add_passkey'))
      const call = at(1).browser()
      must(await signInWith(call, phone))
      const [first, second] = must(await waysIn(one.call)).passkeys
      const proofs = [await proofBy(one, 'remove_passkey'), await proofBy({ call, phone }, 'remove_passkey')] as const
      // Each phone removes the other.
      const all = await Promise.all([
        removePasskey(one.call, second?.id ?? '', proofs[0]),
        removePasskey(call, first?.id ?? '', proofs[1]),
      ])
      expect(all.filter(({ ok }) => ok)).toHaveLength(1)
      const entered = await Promise.all([one.phone, phone].map((left) => signInWith(at(0).browser(), left)))
      expect(entered.filter(({ ok }) => ok)).toHaveLength(1)
    }
  })

  it('one proof starts one change', async () => {
    const meera = await passkeyPerson(at(0), 'Meera')
    for (let round = 0; round < ROUNDS; round += 1) {
      const proof = await proofBy(meera, 'add_passkey')
      const all = await Promise.all(times(AT_ONCE, () => startPasskey(meera.call, proof)))
      expect(all.filter(({ ok }) => ok)).toHaveLength(1)
    }
  })
})
