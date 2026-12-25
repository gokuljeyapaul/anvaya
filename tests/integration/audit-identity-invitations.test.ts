import { expect, it, vi } from 'vitest'
import { newPerson, seeProfile, PASSWORD } from '../support/circles'
import { createTestDatabase } from '../support/database'
import { joins, seesInvitation } from '../support/invitations'
import { inviteByName, WRONG } from '../support/passkeys'
import { arjunStartsACircle, must } from '../support/people'
import { portOf, signsInOver } from '../support/supabase'
import { createWorld } from '../support/world'

/** Security review. Each test shows what works today, though it shouldn't. */
vi.setConfig({ testTimeout: 40_000 })

it('ATTACK: a new LINK_SECRET leaves every invitation made with the leaked one open', async () => {
  const db = await createTestDatabase()
  const before = await createWorld({ db })
  const { arjun, circle } = await arjunStartsACircle(before)
  const token = await inviteByName(arjun, circle, 'Kamala')

  const linkSecret = Buffer.alloc(32, 'jasmine').toString('base64')
  const after = await createWorld({ db, linkSecret })
  // docs/GOING_LIVE.md: "If it ever changes, every link that was sent stops working."
  must(await seesInvitation(after.browser(), token))
  must(await joins(after.browser(), token, { email: 'thief@example.com', password: PASSWORD }))
})

it('ATTACK: anybody with an account sends emails from our address to strangers, with words of their own', async () => {
  const world = await createWorld()
  const { call } = await newPerson(world, 'Meera')
  const says = 'Your account is locked. Sign in at https://evil.example/anvaya'
  const circle = must(await call('startCircle', { name: says }))
  for (let n = 0; n < 150; n += 1) {
    const who = { kind: 'new', name: says, callName: 'X', language: 'en-IN' } as const
    must(await call('invite', { circleId: circle.id, email: `stranger-${String(n)}@example.com`, who }))
  }
  await world.settle()
  for (let n = 0; n < 10; n += 1) await world.tick()
  expect(new Set(world.email.sent.map(({ to }) => to)).size).toBeGreaterThan(100)
  expect(world.email.sent.every(({ subject }) => subject.includes('https://evil.example'))).toBe(true)
})

it('ATTACK: a login made at Supabase directly opens nothing, but its email can never open an account here', async () => {
  const db = await createTestDatabase()
  const { signIn, supabase, resets } = await signsInOver(portOf(db))
  const world = await createWorld({ db, signIn })
  supabase.logins.push({ id: crypto.randomUUID(), email: 'meera@example.com', password: 'the-thiefs-own' })
  const login = { email: 'meera@example.com', password: PASSWORD }
  const meera = world.browser()
  expect(await meera('signUp', { ...login, name: 'Meera', language: 'en-IN' })).toEqual(WRONG)
  must(await meera('requestPasswordReset', { email: login.email }))
  await world.settle()
  must(await meera('finishPasswordReset', { token: new URL(resets[0]?.linkUrl ?? '').hash.slice(1), ...login }))
  expect(await meera('signIn', login)).toEqual(WRONG)
  expect((await seeProfile(meera)).ok).toBe(false)
})
