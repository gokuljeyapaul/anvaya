import { beforeEach, describe, expect, it, vi } from 'vitest'
import { relativeIn } from '../support/circles'
import { endHelper, household, isCalled, records, talksToHelper } from '../support/helper'
import type { Household, Talk } from '../support/helper'
import { has, letterWorld } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { must } from '../support/people'

vi.setConfig({ testTimeout: 30_000 })

let world: LetterWorld
let family: Household
let talk: Talk
beforeEach(async () => {
  world = await letterWorld()
  family = await household(world)
  talk = await talksToHelper(world, family.paati.call)
  const reply = await talk.says('Send a message to Arjun')
  expect(reply.wants).toBe('recording')
  expect(reply.says).toContain('Arjun')
})
const recordsNow = async () => talk.tell({ kind: 'recording', audioId: await records(world, family.paati.call) })
const nothingWent = async () => {
  for (const { call } of [family.arjun, family.meera]) expect((await has(call)).letters).toEqual([])
}

describe('told to record for the wrong person, or when she wanted no message, she records nothing and', () => {
  it('names somebody else', async () => {
    expect(await talk.says('Send a message to Meera')).toMatchObject({ wants: 'recording', pending: null })
    expect(must(await recordsNow()).pending).toMatchObject({ to: 'Meera' })
    await talk.says('Yes')
    expect((await has(family.meera.call)).letters).toHaveLength(1)
    expect((await has(family.arjun.call)).letters).toEqual([])
  })

  it.each(['Any new messages?', 'No', 'That is not what I said', ''])('says something else: %j', async (words) => {
    expect(await talk.says(words)).toMatchObject({ wants: 'words', pending: null })
    // What she was told to record is forgotten.
    expect(await recordsNow()).toMatchObject({ ok: false })
    await nothingWent()
  })

  it('says stop', async () => {
    expect((await talk.says('Stop')).wants).toBe('nothing')
    expect(await recordsNow()).toEqual({ ok: false, error: 'not_found' })
    await nothingWent()
  })

  it('closes the helper', async () => {
    must(await endHelper(family.paati.call, talk.conversationId))
    expect(await recordsNow()).toEqual({ ok: false, error: 'not_found' })
    await nothingWent()
  })
})

it('says something else, or stop, when asked which of two she means', async () => {
  await isCalled(world, await relativeIn(world, family.circle, 'Ravi'), 'Arjun')
  const asked = async () => {
    const talking = await talksToHelper(world, family.paati.call)
    expect((await talking.says('Send a message to Arjun')).wants).toBe('choice')
    return talking
  }
  expect((await (await asked()).says('Send a message to Meera')).says).toContain('Meera')
  expect((await (await asked()).says('Stop')).wants).toBe('nothing')
  await nothingWent()
})
