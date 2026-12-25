import * as shared from '@anvaya/shared'
import type { Endpoint } from '@anvaya/shared'
import { describe, expect, it } from 'vitest'
import { PROMISES } from '../support/readings'

const all = new Map<string, Endpoint>(Object.entries(shared.contract))
const [READING, CIRCLE] = [crypto.randomUUID(), crypto.randomUUID()]

it.each([
  ['seeVoice', 'GET', '/me/voice', { who: 'signed_in' }],
  ['lendVoice', 'PUT', '/me/voice', { who: 'signed_in' }],
  ['takeVoiceBack', 'DELETE', '/me/voice', { who: 'signed_in' }],
  ['seeVoices', 'GET', '/circles/:circleId/voices', { who: 'member', action: 'see_circle' }],
  ['seeTales', 'GET', '/tales', { who: 'signed_in' }],
  ['askForReading', 'POST', '/circles/:circleId/readings', { who: 'member' }],
  ['seeReadings', 'GET', '/circles/:circleId/readings', { who: 'member', action: 'see_circle' }],
  ['seeReading', 'GET', '/readings/:readingId', { who: 'member', thing: 'reading' }],
  ['deleteReading', 'DELETE', '/readings/:readingId', { who: 'member', thing: 'reading' }],
])('offers %s at %s %s', (name, method, path, access) => {
  expect(all.get(name)).toMatchObject({ method, path, access })
})

it('has one list of promises, which the screen shows and the yes repeats', () => {
  expect(new Map<string, unknown>(Object.entries(shared)).get('VOICE_PROMISES')).toEqual(PROMISES)
})

describe('a reading, as every screen gets it', () => {
  const reading = {
    id: READING,
    circleId: CIRCLE,
    what: { kind: 'tale', taleId: 'the-squirrel', title: 'The squirrel' },
    language: 'en-IN',
    voice: { kind: 'copied', person: { personId: crypto.randomUUID(), name: 'Kamala' } },
    madeByAi: true,
    askedBy: { personId: crypto.randomUUID(), name: 'Arjun' },
    status: 'waiting',
    url: null,
    expiresAt: null,
  }
  const accepts = (one: object) => {
    const output = all.get('seeReading')?.output
    expect(output, 'seeReading').toBeDefined()
    return output?.safeParse(one).success
  }

  it('cannot leave out that it is made by AI, or whose voice it copies', () => {
    expect(accepts(reading)).toBe(true)
    expect(accepts({ ...reading, voice: { kind: 'standard' } })).toBe(true)
    for (const less of [
      { ...reading, madeByAi: false },
      { ...reading, madeByAi: undefined },
      { ...reading, voice: undefined },
      { ...reading, voice: { kind: 'copied' } },
      { ...reading, voice: { kind: 'copied', person: { ...reading.voice.person, name: '' } } },
    ]) {
      expect(accepts(less)).toBe(false)
    }
  })
})
