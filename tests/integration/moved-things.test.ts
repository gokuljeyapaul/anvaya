import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson, send } from '../support/circles'
import { allowAi, catchUp, draftWorld, readLetterIn, seeLetterIn, times } from '../support/letter-drafts'
import type { DraftWorld } from '../support/letter-drafts'
import { seeLetters, twoWriters, writeTo } from '../support/letters'
import type { Writers } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { finishMedia, seeMedia, uploads } from '../support/media'
import { must } from '../support/people'
import { answerTo, everythingIn } from '../support/requests'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const MANGOES = 'The mangoes came.'

let world: DraftWorld
let family: Writers
beforeEach(async () => {
  world = await draftWorld()
  family = await twoWriters(world)
})

describe('a letter that names its circle', () => {
  const WHOLE = { to: 'everyone', text: MANGOES, mediaIds: [], sendAs: 'now' }

  it.each([
    ['a whole letter', WHOLE],
    ['one with nothing in it', { ...WHOLE, text: null }],
    ['one that makes no sense', { ...WHOLE, sendAs: 'by pigeon' }],
    ['one to somebody there', { ...WHOLE, to: 'meera' }],
    ['one with a picture of somebody else', { ...WHOLE, mediaIds: [crypto.randomUUID()] }],
  ])('says the same about somebody else’s circle and none: %s', async (_what, letter) => {
    const { call: stranger } = await newPerson(world, 'Somebody')
    const to = letter.to === 'meera' ? { personId: family.meera.id } : letter.to
    const sentTo = async (circleId: string) =>
      everythingIn(await answerTo(world, stranger, 'sendLetter', { ...letter, to, circleId }))
    const nowhere = await sentTo(crypto.randomUUID())
    expect(nowhere).not.toMatchObject({ status: 201 })
    expect(await sentTo(family.circle.id)).toEqual(nowhere)
    expect(must(await seeLetters(family.meera.call)).items).toEqual([])
  })

  it('goes nowhere when it names none', async () => {
    for (const circleId of [undefined, null, 'family']) {
      expect(await send(family.arjun.call, 'sendLetter', { ...WHOLE, circleId })).toMatchObject({ ok: false })
    }
    expect(must(await seeLetters(family.arjun.call)).items).toEqual([])
  })
})

describe('how a letter in another language is going', () => {
  let id: string
  beforeEach(async () => {
    await allowAi(family.arjun.call)
    ;({ id } = must(await writeTo(family.arjun.call, family.circle, family.meera, MANGOES)))
  })
  const look = (language = 'ta-IN') => seeLetterIn(family.meera.call, id, language)

  it('can be looked at, which never asks for one and never costs anything', async () => {
    expect(await look()).toEqual(HIDDEN)
    await catchUp(world)
    expect(times(world.helpers, 'translate_letter')).toBe(0)

    must(await readLetterIn(family.meera.call, id, 'ta-IN'))
    expect(must(await look())).toEqual({ language: 'ta-IN', status: 'working', text: null })
    await catchUp(world)
    expect(must(await look())).toEqual({ language: 'ta-IN', status: 'ready', text: `[ta-IN] ${MANGOES}` })
    expect(await look('hi-IN')).toEqual(HIDDEN)
    expect(times(world.helpers, 'translate_letter')).toBe(1)
  })

  it('is told only to those the letter is for', async () => {
    must(await readLetterIn(family.meera.call, id, 'ta-IN'))
    await catchUp(world)
    const { call: stranger } = await newPerson(world, 'Somebody')
    expect(await seeLetterIn(stranger, id, 'ta-IN')).toEqual(HIDDEN)
    expect(must(await seeLetterIn(family.arjun.call, id, 'ta-IN')).status).toBe('ready')
  })
})

it('a file can only be said to be sent, and whether it is any good is for Anvaya to say', async () => {
  const { call } = family.arjun
  const mediaId = await uploads(world, call, jpeg(), { contentType: 'image/jpeg' })
  for (const status of ['ready', 'refused', 'waiting', undefined]) {
    expect(await send(call, 'finishMedia', { mediaId, status })).toEqual(INVALID)
  }
  expect(must(await seeMedia(call, mediaId)).status).toBe('waiting')
  must(await finishMedia(call, mediaId))
  await world.settle()
  expect(must(await seeMedia(call, mediaId)).status).toBe('ready')
})
