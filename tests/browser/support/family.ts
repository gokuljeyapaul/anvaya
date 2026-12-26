import { expect } from 'vitest'
import { linkTokenIn } from '../../support/browser'
import { joins } from '../../support/invitations'
import { arjunStartsACircle, must, PAATI, PAATI_LOGIN } from '../../support/people'
import type { Played } from './two-phones'
import type { Person } from './steps'

/** Arjun and Paati in one circle, both signed in, each on their phone. */
export async function arjunAndPaati({ origin, local, arjun, other }: Played) {
  const { arjun: call, circle } = await arjunStartsACircle(local)
  const who = { kind: 'new' as const, ...PAATI }
  const { linkUrl } = must(await call('invite', { circleId: circle.id, who }))
  const paati = local.browser()
  must(await joins(paati, linkTokenIn(linkUrl ?? ''), PAATI_LOGIN))
  await signsInWith(arjun, origin, 'arjun@example.com', 'murukku-1996')
  await signsInWith(other, origin, PAATI_LOGIN.email, PAATI_LOGIN.password)
  return { call, circle, paati }
}

export async function signsInWith(phone: Person, origin: string, email: string, password: string): Promise<void> {
  await phone.open(`${origin}/`)
  await phone.types('sign-in.email', email)
  await phone.types('sign-in.password', password)
  await phone.taps('sign-in.go')
  await phone.sees('home.ask')
}

/** Everybody has to be able to read it, on a small phone with large letters. */
export async function fitsLargeLetters(phone: Person & { tab: { run: (code: string) => Promise<unknown> } }) {
  await phone.holds(360, 640)
  await phone.needsLetters(24)
  const wide = await phone.tab.run('document.documentElement.scrollWidth')
  await phone.needsLetters(16)
  await phone.holds(390, 844)
  expect(wide).toBe(360)
}
