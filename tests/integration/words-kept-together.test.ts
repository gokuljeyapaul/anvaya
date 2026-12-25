import { beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { PASSWORD, relativeIn } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { appaTellsAStory, must, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { letWordGo, ourWords } from '../support/words'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const HIDDEN = { ok: false, error: 'not_found' }

let world: World
let asked: Asked
let meera: Someone
let turnId: Awaited<ReturnType<typeof storyIn>>['id']
beforeEach(async () => {
  world = await createWorld()
  asked = await appaTellsAStory(world)
  await world.settle()
  ;({ id: turnId } = await storyIn(asked))
  must(await asked.arjun('confirmSpeaker', { turnId }))
  meera = await relativeIn(world, asked.circle, 'Meera')
})

const keeps = async (call: Call, word = 1) => must(await call('keepWord', { turnId, word })).id
const wordsOf = async (call: Call) => must(await ourWords(call, asked.circle)).items.map((one) => [one.id, one.mine])

it('a word two people kept is there once, and stays until both have let it go', async () => {
  const id = await keeps(asked.arjun)
  expect(await keeps(meera.call)).toBe(id)
  for (const call of [asked.arjun, meera.call]) expect(await wordsOf(call)).toEqual([[id, true]])

  must(await letWordGo(asked.arjun, id))
  expect(await wordsOf(asked.arjun)).toEqual([[id, false]])
  expect(await wordsOf(meera.call)).toEqual([[id, true]])
  // It isn't his any more, so there is nothing left for him to let go.
  expect(await letWordGo(asked.arjun, id)).toEqual(HIDDEN)

  must(await letWordGo(meera.call, id))
  expect(await wordsOf(meera.call)).toEqual([])
  expect(world.problems).toEqual([])
})

it('a word stays for whoever still keeps it when the other closes their account', async () => {
  const id = await keeps(meera.call)
  await keeps(asked.arjun)
  const hers = await keeps(meera.call, 0)
  must(await closeAccount(meera.call, { password: PASSWORD }))
  expect(await wordsOf(asked.arjun)).toEqual([[id, true]])
  expect(hers).not.toBe(id)
  expect(world.problems).toEqual([])
})

it('a word that isn’t theirs looks like one that isn’t there', async () => {
  const id = await keeps(asked.arjun)
  const suresh = await relativeIn(world, must(await asked.arjun('startCircle', { name: 'Others' })), 'Suresh')
  for (const { call } of [meera, suresh]) {
    for (const one of [id, crypto.randomUUID()]) expect(await letWordGo(call, one)).toEqual(HIDDEN)
  }
  expect(await wordsOf(asked.arjun)).toEqual([[id, true]])
})
