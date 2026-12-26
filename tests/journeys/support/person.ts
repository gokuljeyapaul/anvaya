import type { Circle, Input, Language, PersonId } from '@anvaya/shared'
import type { Change } from '../../support/passkeys'
import { newKeys } from './keys'
import type { Keys } from './keys'
import { phoneAt } from './phone'
import type { Phone } from './phone'
import type { Place } from './place'

export type Proof = Input<'closeAccount'>['proof']

/** Somebody with an account, and the phone they are signed in on. */
export interface Person extends Phone {
  name: string
  id: PersonId
  /** Null for somebody who only has a passkey. */
  login: { email: string; password: string } | null
  /** The passkeys on their phone. */
  keys: Keys
  /** Shown once, to somebody who came with a passkey. */
  recoveryCode: string | null
  /** Shows who they are, for this one change. */
  proves: (change: Change) => Promise<Proof>
  /** Has closed their account. */
  isGone: boolean
}

/** What everybody in a journey shares: where it happens, and an internet connection. */
export interface Around {
  place: Place
  home: string
  /** Different every time, so that nobody meets somebody from an earlier journey. */
  run: string
}

/** Nobody can ever have a mailbox there. */
export const emailOf = ({ run }: Around, name: string) => `${name.toLowerCase()}.${run}@journeys.invalid`
const passwordOf = (name: string) => `${name.toLowerCase()}-and-the-mangoes`

export const phoneIn = ({ place, home }: Around, of: string, link?: string): Phone => phoneAt(place, { of, home, link })

type Came = Pick<Person, 'name' | 'id' | 'login'> & Partial<Pick<Person, 'keys' | 'recoveryCode'>>

export function personOn({ place }: Around, phone: Phone, came: Came): Person {
  const person: Person = {
    ...phone,
    keys: newKeys(),
    recoveryCode: null,
    isGone: false,
    ...came,
    proves: async (change) => {
      if (person.login) return { password: person.login.password }
      const { options } = await person.does('startProof', { for: change })
      return { passkey: await person.keys.get(options, place) }
    },
  }
  return person
}

export async function opensAccount(around: Around, name: string, language: Language = 'en-IN'): Promise<Person> {
  const phone = phoneIn(around, name)
  const login = { email: emailOf(around, name), password: passwordOf(name) }
  const { id } = await phone.does('signUp', { name, language, ...login })
  return personOn(around, phone, { name, id, login })
}

export async function opensAccountWithPasskey(
  around: Around,
  name: string,
  language: Language = 'en-IN',
): Promise<Person> {
  const [phone, keys] = [phoneIn(around, name), newKeys()]
  const { options } = await phone.does('startPasskeyAccount', { name, language })
  const passkey = await keys.create(options, around.place)
  const about = { name, language, passkeyName: `${name}'s phone`, passkey }
  const { person, recoveryCode } = await phone.does('finishPasskeyAccount', about)
  return personOn(around, phone, { name, id: person.id, login: null, keys, recoveryCode })
}

/** Joins with a new account and a password. An invitation by email already knows the email. */
export async function joins(around: Around, name: string, invitation: string, byEmail = false): Promise<Person> {
  const phone = phoneIn(around, name)
  const login = { email: emailOf(around, name), password: passwordOf(name) }
  const { password, email } = login
  const { id } = await phone.with(invitation).does('join', byEmail ? { password } : { password, email })
  return personOn(around, phone, { name, id, login })
}

export async function joinsWithPasskey(around: Around, name: string, invitation: string): Promise<Person> {
  const [phone, keys] = [phoneIn(around, name), newKeys()]
  const invited = phone.with(invitation)
  const { options } = await invited.does('startPasskeyJoin')
  const passkey = await keys.create(options, around.place)
  const { person, recoveryCode } = await invited.does('finishPasskeyJoin', { passkeyName: 'My phone', passkey })
  return personOn(around, phone, { name, id: person.id, login: null, keys, recoveryCode })
}

/** The same person on another phone, who has to say who they are first. */
export async function comesInOn(around: Around, person: Person, phone: Phone): Promise<void> {
  if (person.login) {
    await phone.does('signIn', person.login)
    return
  }
  const { options } = await phone.does('startPasskeySignIn')
  await phone.does('finishPasskeySignIn', {
    passkey: await person.keys.get(options, around.place),
  })
}

export async function closesAccount(person: Person): Promise<void> {
  await person.does('closeAccount', { proof: await person.proves('close_account') })
  person.isGone = true
}

/**
 * Whoever runs a circle closes it, and then everybody closes their account. From new phones, whatever became of the old,
 * and only once on each: signing in is what Supabase counts.
 * Throws with the name of everybody who is still there.
 */
export async function goesHome(around: Around, everybody: Person[]): Promise<void> {
  const left = everybody.filter(({ isGone }) => !isGone)
  const stillThere: string[] = []
  const cameBack = new Map<Person, Person>()
  const comesBack = async (person: Person) => {
    const phone = phoneIn(around, person.name)
    await comesInOn(around, person, phone)
    const { name, id, login, keys } = person
    const again = personOn(around, phone, { name, id, login, keys })
    cameBack.set(person, again)
    return again
  }
  const eachTries = async (what: (person: Person) => Promise<void>) => {
    for (const person of left) {
      try {
        await what(cameBack.get(person) ?? (await comesBack(person)))
      } catch (error) {
        cameBack.delete(person)
        stillThere.push(`${person.name} (${person.id}): ${String(error)}`)
      }
    }
  }
  await eachTries(closesCircles)
  await eachTries(closesAccount)
  if (stillThere.length > 0) throw new Error(`Not everything could be taken away again:\n${stillThere.join('\n')}`)
}

async function closesCircles(person: Person): Promise<void> {
  const { items } = await person.does('seeCircles')
  for (const circle of items.filter((one) => runs(one, person))) {
    const proof = await person.proves('close_circle')
    await person.does('closeCircle', { circleId: circle.id, name: circle.name, proof })
  }
}

const runs = ({ members }: Circle, { id }: Person) => members.some((one) => one.id === id && one.role === 'core')
