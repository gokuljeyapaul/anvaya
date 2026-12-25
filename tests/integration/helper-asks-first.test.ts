import type { Language } from '@anvaya/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { removeMember } from '../support/circles'
import { household, readyToSend, waitingIn, records, talksToHelper } from '../support/helper'
import type { Household, Talk } from '../support/helper'
import { has, letterWorld } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { VOICES } from '../support/made/voices'
import { finishMedia, uploads } from '../support/media'
import { must } from '../support/people'
import { expectProblem } from '../support/problems'
import { answerTo } from '../support/requests'

vi.setConfig({ testTimeout: 30_000 })

let world: LetterWorld
let family: Household
let talk: Talk
beforeEach(async () => {
  world = await letterWorld()
  family = await household(world)
  talk = await talksToHelper(world, family.paati.call)
})
const arrived = async () => (await has(family.arjun.call)).letters.length

describe('a clear yes', () => {
  it.each(['Yes', 'yes!', ' YES. '])('is all she says: %j', async (words) => {
    await readyToSend(world, talk)
    await talk.says(words)
    expect(await arrived()).toBe(1)
  })

  it.each<[Language, string]>([
    ['ta-IN', 'ஆமாம்.'],
    ['hi-IN', 'हाँ।'],
    ['ta-IN', 'Yes'],
  ])('can be in her own language: %s %s', async (language, words) => {
    must(
      await family.paati.call('updateProfile', {
        name: 'Kamala',
        language,
        city: null,
        timeZone: null,
        pictureId: null,
      }),
    )
    const talking = await talksToHelper(world, family.paati.call)
    await readyToSend(world, talking)
    await talking.says(words)
    expect(await arrived()).toBe(1)
  })

  it.each(['', 'Yes, but tell Meera first', 'Yes no', 'Not yes', 'Did he say yes?', 'Send it to Meera', 'Hmm'])(
    'is not this, so she is asked again: %j',
    async (words) => {
      await readyToSend(world, talk)
      expect(await talk.says(words)).toMatchObject({ wants: 'yes', pending: { to: 'Arjun' } })
      expect(await arrived()).toBe(0)
      await talk.says('Yes')
      expect(await arrived()).toBe(1)
    },
  )

  it('is never for a model to decide', async () => {
    await readyToSend(world, talk)
    const asked = world.helper.understood.length
    await talk.says('Hmm')
    await talk.says('Yes')
    expect(world.helper.understood).toHaveLength(asked)
  })

  it('means nothing when she was asked nothing', async () => {
    world.helper.answers = () => ({ want: 'yes', name: 'Arjun' })
    await talk.says('Yes')
    await talk.says('Send a message to Arjun')
    await talk.says('Yes')
    expect(await arrived()).toBe(0)
  })
})

describe('a yes counts for one message, once', () => {
  it('a no forgets it, and a later yes brings nothing back', async () => {
    const ready = await readyToSend(world, talk)
    expect(await talk.says('No')).toMatchObject({ pending: null, wants: 'words' })
    await talk.says('Yes')
    await talk.tell({ kind: 'tap', pendingId: waitingIn(ready), yes: true })
    expect(await arrived()).toBe(0)
  })

  it('a yes to the message before it sends neither', async () => {
    const first = await readyToSend(world, talk)
    await talk.says('No')
    await readyToSend(world, talk, 'Send a message to Meera')
    expect(await talk.tell({ kind: 'tap', pendingId: waitingIn(first), yes: true })).toEqual({
      ok: false,
      error: 'not_found',
    })
    world.helper.words.push('Yes')
    const { audioId, uploadUrl } = must(await family.paati.call('startUpload', { contentType: 'audio/webm' }))
    world.upload(uploadUrl)
    await talk.tell({ kind: 'said', audioId, pendingId: waitingIn(first) })
    expect([await arrived(), (await has(family.meera.call)).letters.length]).toEqual([0, 0])
  })

  it('two taps at once send one letter', async () => {
    const ready = await readyToSend(world, talk)
    const tap = { kind: 'tap', pendingId: waitingIn(ready), yes: true } as const
    const done = await Promise.all([talk.tell(tap), talk.tell(tap)])
    expect(done.filter(({ ok }) => ok)).toHaveLength(1)
    expect(await arrived()).toBe(1)
  })

  it('she can tap no', async () => {
    const ready = await readyToSend(world, talk)
    expect(must(await talk.tell({ kind: 'tap', pendingId: waitingIn(ready), yes: false })).pending).toBeNull()
    expect(await arrived()).toBe(0)
  })
})

it('a recording nobody asked for waits for nobody', async () => {
  const audioId = await records(world, family.paati.call)
  expect(await talk.tell({ kind: 'recording', audioId })).toMatchObject({ ok: false })
  await talk.says('Yes')
  expect(await arrived()).toBe(0)
})

it('a recording that is still being cleaned has to be waited for, and can then be sent', async () => {
  await talk.says('Send a message to Arjun')
  let isDone: () => void = () => undefined
  const cleaned = new Promise<void>((resolve) => (isDone = resolve))
  world.files.afterWriting = () => cleaned
  const file = VOICES['audio/mp4']?.() ?? new Uint8Array()
  const audioId = await uploads(world, family.paati.call, file, { kind: 'voice', contentType: 'audio/mp4' })
  must(await finishMedia(family.paati.call, audioId))
  const turn = { kind: 'recording', audioId } as const
  const { conversationId } = talk
  await expectProblem(
    await answerTo(world, family.paati.call, 'tellHelper', { conversationId, turn }),
    409,
    'still_working',
  )
  expect(await arrived()).toBe(0)

  isDone()
  await world.settle()
  expect(must(await talk.tell(turn))).toMatchObject({ wants: 'yes', pending: { to: 'Arjun' } })
  expect(await arrived()).toBe(0)
  await talk.says('Yes')
  expect(await arrived()).toBe(1)
  expect(world.problems).toEqual([])
})

it('sends nothing once she has left, just as tapping would not', async () => {
  const ready = await readyToSend(world, talk)
  must(await removeMember(family.arjun.call, family.circle, family.paati.id))
  const sent = await talk.tell({ kind: 'tap', pendingId: waitingIn(ready), yes: true })
  expect(sent).toEqual({ ok: false, error: 'not_found' })
  expect(await arrived()).toBe(0)
})
