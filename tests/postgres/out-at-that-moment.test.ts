import { afterEach, beforeEach, expect, it } from 'vitest'
import type { DatabasePort } from '../../api/src/integrations/ports'
import type { Call } from '../../web/src/api/client'
import { newPerson, PASSWORD, seeProfile } from '../support/circles'
import { must } from '../support/people'
import {
  addPhone,
  changePassword,
  finishPasskey,
  finishRecovery,
  finishSignIn,
  newRecoveryCode,
  removePasskey,
  startPasskey,
  startRecovery,
  startSignIn,
  waysIn,
} from '../support/passkeys'
import type { Passkey } from '../support/passkeys'
import { newPhone } from '../support/software-passkey'
import type { Phone } from '../support/software-passkey'
import { signsInOver } from '../support/supabase'
import { realDatabase } from './support/database'
import { createOutside } from './support/servers'
import type { Outside, Server } from './support/servers'

const database = realDatabase()
const MEERA = { email: 'meera@example.com', password: PASSWORD }
const NEW_PASSWORD = 'jasmine-by-the-well'

let outside: Outside
let server: Server
let resets: { linkUrl: string }[]
/** The next query like this waits until it is let go. */
let stopsAt: { query: RegExp; reached: () => void; go: Promise<void> } | null = null

function stopping(port: DatabasePort): DatabasePort {
  return {
    async query(sql, params) {
      if (stopsAt?.query.test(sql)) {
        const { reached, go } = stopsAt
        stopsAt = null
        reached()
        await go
      }
      return port.query(sql, params)
    },
    transaction: (work) => port.transaction((tx) => work(stopping(tx))),
  }
}

beforeEach(async () => {
  await database().pool.query('truncate person, circle, guess cascade')
  const port = stopping(database().port)
  const live = await signsInOver(port)
  resets = live.resets
  outside = createOutside({ port }, live.signIn)
  server = outside.startServer()
})
afterEach(async () => {
  stopsAt = null
  await outside.settle()
  expect(outside.problems).toEqual([])
})

interface Lost {
  meera: Call
  /** Somebody else, who knows her password and holds her lost phone, and is signed in on it. */
  thief: Call
  /** The thief again, on one that isn't. */
  other: Call
  phone: Phone
  passkey: Passkey
  recoveryCode: string
  /** Kept in the email, before anything begins. */
  link: string
}
type Does = (lost: Lost) => Promise<() => Promise<unknown>>

/** Everything that can still be on its way. Its answers are made first, so only the last request is in question. */
const COMES_IN: Record<string, { stops: RegExp; does: Does }> = {
  'a sign-in with the password': {
    stops: /insert into session/i,
    does: ({ other }) => Promise.resolve(() => other('signIn', MEERA)),
  },
  'a sign-in with the passkey': {
    stops: /insert into session/i,
    does: async ({ other, phone }) => {
      const answer = await phone.get(must(await startSignIn(other)).options)
      return () => finishSignIn(other, answer)
    },
  },
  'coming back with the recovery code': {
    stops: /insert into session/i,
    does: async ({ other, recoveryCode }) => {
      const answer = await newPhone().create(must(await startRecovery(other, recoveryCode)).options)
      return () => finishRecovery(other, recoveryCode, answer)
    },
  },
  'one more passkey': {
    stops: /insert into passkey\b(?!_)/i,
    does: async ({ thief }) => {
      const answer = await newPhone().create(must(await startPasskey(thief, { password: PASSWORD })).options)
      return () => finishPasskey(thief, 'Sneaky', answer)
    },
  },
  'a new recovery code': {
    stops: /insert into recovery_code/i,
    does: ({ thief }) => Promise.resolve(() => newRecoveryCode(thief, { password: PASSWORD })),
  },
}

const THROWS_OUT = {
  'a reset': ({ meera, link }) =>
    Promise.resolve(() => meera('finishPasswordReset', { token: link, password: NEW_PASSWORD })),
  'another password': ({ meera }) => Promise.resolve(() => changePassword(meera, NEW_PASSWORD, { password: PASSWORD })),
  'removing the passkey': ({ meera, passkey }) =>
    Promise.resolve(() => removePasskey(meera, passkey.id, { password: PASSWORD })),
} satisfies Record<string, Does>

/** Only pairs where it makes no difference which of the two comes first: whoever is thrown out has nothing left. */
it.each<[keyof typeof COMES_IN, keyof typeof THROWS_OUT, string[]]>([
  ['a sign-in with the password', 'a reset', []],
  ['a sign-in with the password', 'another password', ['Lost']],
  ['a sign-in with the passkey', 'a reset', []],
  ['a sign-in with the passkey', 'removing the passkey', []],
  ['coming back with the recovery code', 'a reset', []],
  ['one more passkey', 'a reset', []],
  ['a new recovery code', 'a reset', []],
  ['a new recovery code', 'another password', ['Lost']],
  ['a new recovery code', 'removing the passkey', []],
])('%s that was on its way opens nothing after %s', async (comes, goes, left) => {
  const lost = await lostPhone()
  const { stops, does } = COMES_IN[comes] ?? {}
  if (!stops || !does) throw new Error('There is no such way')
  const comesIn = await does(lost)
  const throwsOut = await THROWS_OUT[goes](lost)

  let letGo: () => void = () => undefined
  const reached = new Promise<void>((resolve) => {
    stopsAt = { query: stops, reached: resolve, go: new Promise((go) => (letGo = go)) }
  })
  const late = comesIn()
  await Promise.race([reached, late])
  expect(stopsAt, 'it was stopped at the last moment').toBeNull()
  const gone = throwsOut()
  // Either it is done now, or it waits in line behind what we hold.
  await Promise.race([
    gone,
    database()
      .heldUp(1)
      .catch(() => undefined),
  ])
  letGo()
  const came = (await late) as { data?: { recoveryCode?: string } }
  expect(await gone).toMatchObject({ ok: true })

  expect((await seeProfile(lost.other)).ok).toBe(false)
  expect((await seeProfile(lost.thief)).ok).toBe(false)
  for (const code of [lost.recoveryCode, came.data?.recoveryCode ?? 'none']) {
    expect((await startRecovery(lost.other, code)).ok).toBe(false)
  }
  const password = goes === 'removing the passkey' ? PASSWORD : NEW_PASSWORD
  const home = server.browser()
  must(await home('signIn', { ...MEERA, password }))
  const { passkeys, hasRecoveryCode } = must(await waysIn(home))
  expect(passkeys.map(({ name }) => name)).toEqual(left)
  if (goes !== 'another password') expect(hasRecoveryCode).toBe(false)
})

async function lostPhone(): Promise<Lost> {
  const { call: meera } = await newPerson(server, 'Meera')
  const [thief, other] = [server.browser(), server.browser()]
  must(await thief('signIn', MEERA))
  const { phone, passkey } = await addPhone(meera, 'Lost', { password: PASSWORD })
  const { recoveryCode } = must(await newRecoveryCode(meera, { password: PASSWORD }))
  must(await meera('requestPasswordReset', { email: MEERA.email }))
  await server.settle()
  const link = new URL(resets.at(-1)?.linkUrl ?? '').hash.slice(1)
  return { meera, thief, other, phone, passkey, recoveryCode, link }
}
