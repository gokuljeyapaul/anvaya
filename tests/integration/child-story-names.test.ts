import { beforeEach, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { handedOver, NOT_FOUND, seeShelf, seeStories, seeStory, seeView, shelves } from '../support/children'
import { PASSWORD, send } from '../support/circles'
import { must } from '../support/people'
import { changePost, writes } from '../support/timelines'
import { letWordGo, ourWords } from '../support/words'
import { createWorld } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

let family: Awaited<ReturnType<typeof handedOver>>
/** Meera's own phone, somewhere else. */
let herOther: Call
beforeEach(async () => {
  const world = await createWorld()
  family = await handedOver(world)
  herOther = world.browser()
  must(await herOther('signIn', { email: 'meera@example.com', password: PASSWORD }))
})

/** Whoever told the story, as one of the family calls them. */
const callsHim = (call: Call, callName: string) =>
  send(call, 'changeRelationship', { circleId: family.circle.id, personId: family.appaId, callName })
const correctsHisName = (name: string) =>
  send(family.arjun.call, 'changeMember', { circleId: family.circle.id, personId: family.appaId, name })

it.each<[string, string, () => Promise<{ ok: boolean }>]>([
  ['a core member corrects the teller’s name', 'Raghavan', () => correctsHisName('Raghavan')],
  ['their adult calls the teller something else', 'Thatha', () => callsHim(herOther, 'Thatha')],
])('when %s, the story waits until the adult has looked again', async (_what, from, changes) => {
  const { phone, child, storyId } = family
  must(await seeStory(phone, storyId))
  expect(await changes()).toMatchObject({ ok: true })
  expect(must(await seeStories(phone)).items).toEqual([])
  expect(await seeStory(phone, storyId)).toEqual(NOT_FOUND)
  expect(must(await seeShelf(herOther, child.id)).items).toMatchObject([{ turnId: storyId, isOpen: false }])

  await shelves(herOther, child.id, storyId)
  expect(must(await seeStories(phone)).items).toMatchObject([{ turnId: storyId, from }])
  expect(must(await seeStory(phone, storyId)).from).toBe(from)
})

it('what else changes in the family changes nothing that the child sees', async () => {
  const { arjun, circle, phone, child, storyId } = family
  const seen = async () => {
    const { turnId, title, from, scenes } = must(await seeStory(phone, storyId))
    return [must(await seeView(phone)), must(await seeStories(phone)), { turnId, title, from, scenes }]
  }
  const before = await seen()

  must(await send(arjun.call, 'changeCircle', { circleId: circle.id, name: 'The Ramans' }))
  must(await callsHim(arjun.call, 'Thatha'))
  must(await herOther('keepWord', { turnId: storyId, word: 0 }))
  expect(await seen()).toEqual(before)
  const [kept] = must(await ourWords(herOther, circle)).items
  must(await letWordGo(herOther, kept?.id ?? ''))
  const post = await writes(arjun.call, 'The beach', [circle])
  must(await changePost(arjun.call, post, { text: 'The beach at Mahabalipuram' }))

  expect(await seen()).toEqual(before)
  expect(must(await seeShelf(herOther, child.id)).items).toMatchObject([{ isOpen: true }])
})
