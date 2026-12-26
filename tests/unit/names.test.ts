import { contract } from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { expect, it } from 'vitest'

const all = new Map(Object.entries<Endpoint>(contract))
const id = crypto.randomUUID()
const language = 'ta-IN'
const teller = { name: 'Raman', callName: 'Appa', language }
const who = { kind: 'new', name: 'Kamala', callName: 'Paati', language }

/** Every place where somebody chooses what a person or a circle is called. */
const CHOOSES: [string, (name: string) => object][] = [
  ['signUp', (name) => ({ name, email: 'a@example.com', password: 'coffee-before-dawn', language })],
  ['startPasskeyAccount', (name) => ({ name, language })],
  ['updateProfile', (name) => ({ name, language, city: null, timeZone: null, pictureId: null })],
  ['startCircle', (name) => ({ name })],
  ['startCircle', (name) => ({ name: 'Raman family', teller: { ...teller, name } })],
  ['startCircle', (name) => ({ name: 'Raman family', teller: { ...teller, callName: name } })],
  ['changeCircle', (name) => ({ circleId: id, name })],
  ['addMember', (name) => ({ circleId: id, ...teller, name })],
  ['addMember', (name) => ({ circleId: id, ...teller, callName: name })],
  ['invite', (name) => ({ circleId: id, who: { ...who, name } })],
  ['invite', (name) => ({ circleId: id, who: { ...who, callName: name } })],
  ['changeMember', (name) => ({ circleId: id, personId: id, name })],
  ['changeRelationship', (name) => ({ circleId: id, personId: id, callName: name })],
]
const accepts = (request: string, input: object) => all.get(request)?.input.safeParse(input).success

it.each(CHOOSES)('%s takes a name, but not an address or a second line (%#)', (request, saying) => {
  for (const good of ['R.Kumar', 'Dr. Rao', 'ராமன் தாத்தா', "D'Souza", 'அம்மா ❤️', 'Raman (Chennai)', 'Wwwanda']) {
    expect(accepts(request, saying(good)), good).toBe(true)
  }
  const [cr, lf, nel, line, paragraph] = [13, 10, 0x85, 0x2028, 0x2029].map((code) => String.fromCodePoint(code))
  const breaks = [cr, lf, nel, line, paragraph].map((one) => `Hello${one ?? ''}Pay here`)
  for (const bad of [
    'https://evil.example',
    'see HTTP://evil.example',
    'www.evil.example',
    'WWW.evil.example',
    ...breaks,
  ]) {
    expect(accepts(request, saying(bad)), JSON.stringify(bad)).toBe(false)
  }
})
