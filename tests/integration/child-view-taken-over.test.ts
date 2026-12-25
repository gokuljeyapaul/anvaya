import { beforeEach, expect, it, vi } from 'vitest'
import type { SignedIn } from '../../api/src/integrations/ports'
import type { Call } from '../../web/src/api/client'
import { handedOver, leaveView, openView, seeView, VIEW_OPEN } from '../support/children'
import { PASSWORD } from '../support/circles'
import { must } from '../support/people'
import {
  finishAccount,
  finishJoin,
  finishRecovery,
  inviteByName,
  newRecoveryCode,
  SIGNED_OUT,
  startAccount,
  startJoin,
  startRecovery,
} from '../support/passkeys'
import { newPhone } from '../support/software-passkey'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })
const MEERA = { email: 'meera@example.com', password: PASSWORD }
const KAVYA = { email: 'kavya@example.com', password: PASSWORD }

let world: World
let family: Awaited<ReturnType<typeof handedOver>>
let phone: Call
beforeEach(async () => {
  // Nobody sends email, so whoever invites gets the link.
  world = await createWorld({ email: null })
  family = await handedOver(world)
  phone = family.phone
  must(await leaveView(phone, { password: PASSWORD }))
})

type Opens = 'signIn' | 'signUp' | 'openSession' | 'finishGoogle'
/** Runs `meanwhile` once the new session is there, and before anybody has answered. Gives back every such session. */
function whenOpened(how: Opens, meanwhile: () => Promise<unknown>): SignedIn[] {
  const made: SignedIn[] = []
  const work = world.signIn[how].bind(world.signIn) as (input: unknown) => Promise<SignedIn | null>
  const slow = async (input: unknown) => {
    const session = await work(input)
    if (session) made.push(session)
    if (made.length === 1) await meanwhile()
    return session
  }
  vi.spyOn(world.signIn, how).mockImplementation(slow)
  return made
}

const handsOver = async () => must(await openView(phone, family.child.id))
/** Each has begun already, so only the last step is still to come. */
const WAYS: [string, Opens, () => Promise<() => Promise<unknown>>][] = [
  ['signs in', 'signIn', () => Promise.resolve(() => phone('signIn', MEERA))],
  ['signs up', 'signUp', () => Promise.resolve(() => phone('signUp', { ...KAVYA, name: 'Kavya', language: 'en-IN' }))],
  [
    'comes with Google',
    'finishGoogle',
    () => Promise.resolve(() => phone('finishGoogle', { code: 'google@example.com', state: 'state-1' })),
  ],
  [
    'joins with a password',
    'signUp',
    async () => {
      const token = await inviteByName(family.arjun.call, family.circle, 'Kavya')
      return () => phone('join', { token, ...KAVYA })
    },
  ],
  [
    'makes an account with a passkey',
    'openSession',
    async () => {
      const passkey = await newPhone().create(must(await startAccount(phone, 'Kavya')).options)
      return () => finishAccount(phone, 'Kavya', passkey)
    },
  ],
  [
    'joins with a passkey',
    'openSession',
    async () => {
      const token = await inviteByName(family.arjun.call, family.circle, 'Kavya')
      const passkey = await newPhone().create(must(await startJoin(phone, token)).options)
      return () => finishJoin(phone, token, passkey)
    },
  ],
  [
    'comes back to another account with a code',
    'openSession',
    async () => {
      const { recoveryCode } = must(await newRecoveryCode(family.arjun.call, { password: PASSWORD }))
      const passkey = await newPhone().create(must(await startRecovery(phone, recoveryCode)).options)
      return () => finishRecovery(phone, recoveryCode, passkey)
    },
  ],
]

it.each(WAYS)('whoever %s too late gets no cookie, and their new session has ended', async (_who, how, begin) => {
  const finish = await begin()
  const made = whenOpened(how, handsOver)
  const cookie = world.cookieOf(phone)
  expect(await finish()).toEqual(VIEW_OPEN)
  expect(world.cookieOf(phone)).toBe(cookie)
  must(await seeView(phone))
  expect(made).toHaveLength(1)
  for (const { sessionToken } of made) expect(await world.signIn.loginFor(sessionToken)).toBeNull()
  expect(world.problems).toEqual([])
})

it('an account that was made too late is there, and its owner can sign in elsewhere', async () => {
  const token = await inviteByName(family.arjun.call, family.circle, 'Kavya')
  whenOpened('signUp', handsOver)
  expect(await phone('join', { token, ...KAVYA })).toEqual(VIEW_OPEN)
  const hers = world.browser()
  must(await hers('signIn', KAVYA))
  expect(must(await hers('home', {})).circles.map(({ id }) => id)).toEqual([family.circle.id])
})

it('a view can’t be opened with a session that was replaced while it was on its way', async () => {
  const old = world.cookieOf(phone)
  let hasSignedIn = false
  world.beforeQuery = async (sql) => {
    if (hasSignedIn || !sql.includes('insert into child_view')) return
    hasSignedIn = true
    must(await phone('signIn', MEERA))
  }
  expect(await openView(phone, family.child.id)).toEqual(SIGNED_OUT)
  expect(hasSignedIn).toBe(true)
  // This phone has the new session, and no child has it.
  must(await phone('home', {}))
  expect((await seeView(phone)).ok).toBe(false)
  expect((await world.send('GET', '/me', { cookie: old })).status).toBe(401)
})

it('nor is one freed by a sign-in that began with the session before that', async () => {
  let isLate = true
  const made = whenOpened('signIn', async () => {
    isLate = false
    must(await phone('signIn', MEERA))
    await handsOver()
  })
  expect(await phone('signIn', MEERA)).toEqual(SIGNED_OUT)
  expect(isLate).toBe(false)
  expect(await phone('home', {})).toEqual(VIEW_OPEN)
  const alive = await Promise.all(made.map(({ sessionToken }) => world.signIn.loginFor(sessionToken)))
  expect(alive.filter((login) => login !== null)).toHaveLength(1)
})

it('pressing the button for the child’s view twice opens it', async () => {
  const both = await Promise.all([1, 2].map(() => openView(phone, family.child.id)))
  expect(both.some(({ ok }) => ok)).toBe(true)
  must(await seeView(phone))
})

it('a Google page that was waiting when the view opened comes back to a child’s phone', async () => {
  must(await phone('startGoogle', {}))
  await handsOver()
  const cookie = world.cookieOf(phone)
  const asked = vi.spyOn(world.signIn, 'finishGoogle')
  expect(await phone('finishGoogle', { code: 'meera@example.com', state: 'state-1' })).toEqual(VIEW_OPEN)
  expect(asked).not.toHaveBeenCalled()
  expect(world.cookieOf(phone)).toBe(cookie)
  must(await seeView(phone))
})
