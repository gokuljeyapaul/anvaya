import { beforeEach, expect, it, vi } from 'vitest'
import { send } from '../support/circles'
import { asks, says } from '../support/gatherings'
import { seeLetter, sendLetter } from '../support/letters'
import { allowChild, bothParents, childrenIn, keepChildOut, twoCircles } from '../support/parents'
import type { TwoCircles } from '../support/parents'
import { must } from '../support/people'
import { seePost, seesIn, sharePost, writes } from '../support/timelines'

/** What `places.sure` in web/src/flows/same-words/children.ts tells a parent before a child is shown in a circle no more. */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })
const NOT_FOUND = { ok: false, error: 'not_found' }

let family: TwoCircles
let hers: string
let his: string
beforeEach(async () => {
  family = await twoCircles()
  const { world, arjun, meera, circle, child } = family
  await bothParents(family, [circle])
  hers = await writes(meera.call, 'Her post', [circle], { forChildId: child.id })
  his = await writes(arjun.call, 'His post', [circle], { forChildId: child.id })
  await world.settle()
})

it('nobody there reads the nickname or the posts, and each parent keeps their own', async () => {
  const { world, arjun, meera, appa, circle, child } = family
  expect(await seesIn(appa.call, circle)).toEqual(expect.arrayContaining(['Her post', 'His post']))
  must(await keepChildOut(arjun.call, child.id, circle))
  await world.settle()
  expect(must(await childrenIn(appa.call, circle)).items).toEqual([])
  for (const id of [hers, his]) expect(await seePost(appa.call, id)).toEqual(NOT_FOUND)
  expect(must(await seePost(meera.call, hers))).toMatchObject({ text: 'Her post', forChild: { name: 'Bujji' } })
  expect(must(await seePost(arjun.call, his))).toMatchObject({ text: 'His post', forChild: { name: 'Bujji' } })
  // It is not kept for the other one.
  expect(await seePost(arjun.call, hers)).toEqual(NOT_FOUND)
  expect(await seePost(meera.call, his)).toEqual(NOT_FOUND)
})

it('after a new yes, each can share their own post there again, and nothing comes back by itself', async () => {
  const { world, arjun, meera, appa, circle, child } = family
  must(await keepChildOut(arjun.call, child.id, circle))
  expect(await sharePost(arjun.call, his, circle)).toMatchObject({ ok: false })
  must(await allowChild(arjun.call, child.id, circle))
  await world.settle()
  for (const id of [hers, his]) expect(await seePost(appa.call, id)).toEqual(NOT_FOUND)
  must(await sharePost(arjun.call, his, circle))
  must(await sharePost(meera.call, hers, circle))
  await world.settle()
  expect(await seesIn(appa.call, circle)).toEqual(expect.arrayContaining(['Her post', 'His post']))
})

it('a letter that has landed and a story that was told stay there, without the nickname', async () => {
  const { world, arjun, meera, appa, circle, child } = family
  const more = { sendAs: 'now', forChildId: child.id } as const
  const { id } = must(await sendLetter(meera.call, circle, { to: { personId: appa.id }, text: 'A letter', ...more }))
  const { thread } = must(await asks(arjun.call, circle, appa, 'Who sang?', { forChildId: child.id }))
  await world.settle()
  await says(appa.call, thread.id, 'Paati sang.')
  must(await keepChildOut(arjun.call, child.id, circle))
  await world.settle()
  const letter = must(await seeLetter(appa.call, id))
  expect(letter.text).toBe('A letter')
  const told = JSON.stringify(must(await send(appa.call, 'seeThread', { threadId: thread.id })))
  expect(told).toContain('Paati sang.')
  expect(told + JSON.stringify(letter)).not.toContain('Bujji')
})
