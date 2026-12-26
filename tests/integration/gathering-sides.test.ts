import { expect, it, vi } from 'vitest'
import { leaveCircle, PASSWORD, relativeIn, send, setRole } from '../support/circles'
import { closeAccount } from '../support/closing'
import { seeNews } from '../support/home'
import {
  addSaid,
  addSide,
  ASKED,
  asks,
  gatheredFamily,
  says,
  seeGathering,
  SIDES_MAX,
  TOLD,
  wordsIn,
} from '../support/gatherings'
import { must } from '../support/people'
import { BAD, block, holdBack, NOT_FOUND, report } from '../support/safety'
import { recordsFor } from '../support/sounds'

vi.setConfig({ testTimeout: 30_000 })
const refused = (error: string) => ({ ok: false, error })

it('a side is a thread of its own, by whoever added it, and says which one it belongs to', async () => {
  const { arjun, meera, appa, paati, threadId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  expect(side).toMatchObject({ kind: 'story', author: { name: 'Kamala' }, speakerConfirmed: true })
  expect(side.threadId).not.toBe(threadId)
  for (const { call } of [arjun, meera, appa, paati]) {
    const seen = must(await seeGathering(call, threadId))
    expect(seen.threads).toMatchObject([
      { id: threadId, teller: { name: 'Raman' } },
      { id: side.threadId, askedBy: { name: 'Arjun' }, teller: { name: 'Kamala' }, sideOf: threadId },
    ])
    expect(seen.threads[0]).not.toHaveProperty('sideOf')
    // The same from wherever somebody comes.
    expect(must(await seeGathering(call, side.threadId)).id).toBe(seen.id)
    expect(must(await call('seeThread', { threadId: side.threadId }))).toMatchObject({ sideOf: threadId })
  }
  // The list has the questions, and a side isn't one.
  const { items } = must(
    await meera.call('seeThreads', { circleId: must(await seeGathering(meera.call, threadId)).circleId }),
  )
  expect(items.map(({ id }) => id)).toEqual([threadId])
})

it('everybody but the author finds a new side in the news, once, and where it belongs', async () => {
  const { arjun, meera, appa, paati, threadId } = await gatheredFamily()
  const { id, threadId: sideThread } = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  for (const { call } of [arjun, meera, appa]) {
    const news = must(await seeNews(call)).items.filter(({ turnId }) => turnId === id)
    expect(news).toMatchObject([{ kind: 'story', threadId: sideThread, sideOf: threadId, from: { name: 'Kamala' } }])
  }
  expect(must(await seeNews(paati.call)).items.map(({ turnId }) => turnId)).not.toContain(id)
  must(await meera.call('markHeard', { threadId: sideThread, turnId: id }))
  expect(must(await seeNews(meera.call)).items.map(({ turnId }) => turnId)).not.toContain(id)
})

it('a side can be as long as a story, and one that is longer is kept for its teller alone', async () => {
  const { world, meera, paati, threadId } = await gatheredFamily({ messageMostSeconds: 60, storyMostSeconds: 300 })
  const record = async (minutes: number) =>
    addSaid(paati.call, threadId, {
      kind: 'audio',
      audioId: await recordsFor(world, paati.call, { minutes }),
    } as Parameters<typeof addSaid>[2])
  const side = must(await record(4))
  must(await meera.call('play', { turnId: side.id }))
  const longer = must(await record(6))
  expect(longer).toMatchObject({ check: { status: 'too_long' } })
  expect(await meera.call('play', { turnId: longer.id })).toEqual(NOT_FOUND)
})

it('nobody adds a side before the circle can hear a story there', async () => {
  const { arjun, meera, appa, paati, circle } = await gatheredFamily()
  const { id } = must(await asks(arjun.call, circle, appa, 'And your school?')).thread
  const everybody = async () =>
    Promise.all([arjun, appa, meera, paati].map(({ call }) => addSide(call, id, 'I know that one!')))
  const early = [refused('no_story_yet'), refused('no_story_yet'), NOT_FOUND, NOT_FOUND]
  expect(await everybody()).toEqual(early)
  const { id: turnId } = await says(appa.call, id, 'Under a tree.')
  // Only the two of them hear it so far, and a side would open the question to everybody.
  expect(await everybody()).toEqual(early)
  must(await arjun.call('confirmSpeaker', { turnId }))
  for (const side of await everybody()) must(side)
})

it('whoever asked and whoever told can add a side for everybody, beside what they say to each other', async () => {
  const { arjun, meera, appa, threadId } = await gatheredFamily()
  await says(arjun.call, threadId, 'Only for you, Appa.')
  must(await addSide(arjun.call, threadId, 'I took the same bus.'))
  must(await addSide(appa.call, threadId, 'It was the 21G.'))
  expect(await wordsIn(meera.call, threadId)).toEqual([ASKED, TOLD, 'I took the same bus.', 'It was the 21G.'])
  expect(await wordsIn(appa.call, threadId)).toContain('Only for you, Appa.')
})

it('what the asker and whoever added a side say to each other is only for the two', async () => {
  const { arjun, meera, appa, paati, threadId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  await says(arjun.call, side.threadId, 'Were you cold?')
  await says(paati.call, side.threadId, 'Very.')
  for (const { call } of [arjun, paati]) expect(await wordsIn(call, threadId)).toContain('Very.')
  for (const { call } of [meera, appa]) {
    expect(await wordsIn(call, threadId)).toEqual([ASKED, TOLD, 'I had no umbrella.'])
    expect(await call('reply', { threadId: side.threadId, said: { kind: 'text', text: 'Me too!' } })).toEqual(NOT_FOUND)
  }
})

it('sent twice it is one side, and the same words from somebody else are another', async () => {
  const { world, meera, paati, threadId } = await gatheredFamily()
  const first = must(await addSide(paati.call, threadId, 'I was there.'))
  expect(must(await addSide(paati.call, threadId, 'I was there.')).id).toBe(first.id)
  const [one, other] = await Promise.all([1, 2].map(() => addSide(meera.call, threadId, 'I was there.')))
  expect(one).toMatchObject({ ok: true })
  expect(one?.ok && other?.ok && one.data.id === other.data.id).toBe(true)
  const audioId = await recordsFor(world, paati.call, { minutes: 1 })
  const said = { kind: 'audio', audioId } as Parameters<typeof addSaid>[2]
  const spoken = must(await addSaid(paati.call, threadId, said))
  expect(must(await addSaid(paati.call, threadId, said)).id).toBe(spoken.id)
  expect(must(await seeGathering(meera.call, threadId)).threads).toHaveLength(4)
})

it('one person can’t fill a gathering, not even with everything at once, and deleting makes room', async () => {
  const { meera, paati, threadId } = await gatheredFamily()
  const all = await Promise.all(
    Array.from({ length: SIDES_MAX + 2 }, (_, i) => addSide(paati.call, threadId, `Side ${String(i)}`)),
  )
  const added = all.flatMap((one) => (one.ok ? [one.data] : []))
  expect(added).toHaveLength(SIDES_MAX)
  expect(all.filter(({ ok }) => !ok)).toEqual([refused('sides_full'), refused('sides_full')])
  // Not by adding to a side instead.
  expect(await addSide(paati.call, added[0]?.threadId ?? '', 'And more')).toEqual(refused('sides_full'))
  must(await addSide(meera.call, threadId, 'Mine'))
  must(await paati.call('deleteTurn', { turnId: added[0]?.id ?? '' }))
  must(await addSide(paati.call, threadId, 'Another'))
})

it('a side that is being checked or held is there for its author alone, and leaves no trace', async () => {
  const family = await gatheredFamily()
  const { world, arjun, meera, paati, threadId } = family
  const before = JSON.stringify(must(await seeGathering(meera.call, threadId)))
  const seenByOthers = async () => {
    for (const { call } of [arjun, meera]) expect(await wordsIn(call, threadId)).toEqual([ASKED, TOLD])
    expect(JSON.stringify(must(await seeGathering(meera.call, threadId)))).toBe(before)
  }
  const letGo = holdBack(family)
  const side = must(await addSide(paati.call, threadId, `Words ${BAD}`))
  expect(side).toMatchObject({ check: { status: 'checking' } })
  await seenByOthers()
  letGo()
  await world.settle()
  await seenByOthers()
  const own = must(await seeGathering(paati.call, threadId)).threads.at(-1)
  expect(own).toMatchObject({ sideOf: threadId, turns: [{ id: side.id, check: { status: 'held' } }] })
  for (const { call } of [arjun, meera]) expect(await seeGathering(call, side.threadId)).toEqual(NOT_FOUND)
})

it('whoever reported or blocked doesn’t find a side any more, and nobody else notices', async () => {
  const { arjun, meera, appa, paati, threadId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  must(await report(meera.call, { kind: 'turn', id: side.id }))
  must(await block(appa.call, paati))
  for (const { call } of [meera, appa]) {
    expect(await wordsIn(call, threadId)).toEqual([ASKED, TOLD])
    expect(await seeGathering(call, side.threadId)).toEqual(NOT_FOUND)
    expect(must(await seeNews(call)).items.map(({ turnId }) => turnId)).not.toContain(side.id)
  }
  expect(await wordsIn(arjun.call, threadId)).toHaveLength(3)
  must(await addSide(paati.call, threadId, 'And no shoes.'))
})

it('for somebody who may hear only a side, nothing says that it is one', async () => {
  const { meera, paati, threadId, storyId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  const [first] = must(await seeGathering(meera.call, threadId)).threads
  for (const id of [first?.turns[0]?.id ?? '', storyId]) must(await report(meera.call, { kind: 'turn', id } as never))
  const seen = [
    must(await seeGathering(meera.call, side.threadId)),
    must(await meera.call('seeThread', { threadId: side.threadId })),
    must(await seeNews(meera.call)),
    must(await send<object>(meera.call, 'seeTimeline', {})),
  ]
  for (const one of seen) {
    const text = JSON.stringify(one)
    for (const hint of ['sideOf', threadId, storyId, ASKED, 'Raman"']) expect(text).not.toContain(hint)
  }
  expect(seen[0]).toMatchObject({ threads: [{ id: side.threadId }] })
})

it('a core member can take a side out of the circle, and the story stays', async () => {
  const { arjun, meera, paati, circle, threadId } = await gatheredFamily()
  const { id: turnId } = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  must(await arjun.call('takeOutStory', { circleId: circle.id, turnId }))
  expect(await wordsIn(meera.call, threadId)).toEqual([ASKED, TOLD])
  expect(await wordsIn(paati.call, threadId)).toContain('I had no umbrella.')
})

it('deleting the story takes no side along, and deleting a side takes no other', async () => {
  const { meera, appa, paati, threadId, storyId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  must(await addSide(meera.call, side.threadId, 'She never has one.'))
  must(await appa.call('deleteTurn', { turnId: storyId }))
  // Else nobody would know what the sides are about.
  expect(await wordsIn(meera.call, threadId)).toEqual([ASKED, 'I had no umbrella.', 'She never has one.'])
  must(await addSide(meera.call, threadId, 'I still like it.'))
  expect(await meera.call('deleteTurn', { turnId: side.id })).toEqual(NOT_FOUND)
  must(await paati.call('deleteTurn', { turnId: side.id }))
  expect(await wordsIn(meera.call, threadId)).toEqual([ASKED, 'She never has one.', 'I still like it.'])
})

it('closing an account takes along what they told, and nothing that others did', async () => {
  const { world, arjun, meera, appa, paati, circle, threadId, storyId } = await gatheredFamily()
  // Somebody has to run the circle afterwards.
  for (const { id } of [meera, appa]) must(await setRole(arjun.call, circle, id, 'core'))
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  must(await addSide(meera.call, side.threadId, 'She never has one.'))
  must(await closeAccount(paati.call, { password: PASSWORD }))
  await world.settle()
  expect(await wordsIn(meera.call, threadId)).toEqual([ASKED, TOLD, 'She never has one.'])
  must(await appa.call('deleteTurn', { turnId: storyId }))
  must(await closeAccount(arjun.call, { password: PASSWORD }))
  await world.settle()
  expect(await wordsIn(appa.call, threadId)).toEqual([ASKED, 'She never has one.'])
  expect(must(await seeGathering(appa.call, threadId)).threads[0]).toMatchObject({ askedBy: { name: null } })
  // Nothing of it is left once the last of them has gone.
  must(await closeAccount(meera.call, { password: PASSWORD }))
  await world.settle()
  expect((await world.db.query('select 1 from thread')).rows).toEqual([])
  expect(world.problems).toEqual([])
})

it('whoever leaves the circle hears nothing of it any more, and whoever comes later hears all of it', async () => {
  const { world, paati, circle, threadId } = await gatheredFamily()
  const side = must(await addSide(paati.call, threadId, 'I had no umbrella.'))
  must(await leaveCircle(paati.call, circle))
  for (const id of [threadId, side.threadId]) {
    expect(await seeGathering(paati.call, id)).toEqual(NOT_FOUND)
    expect(await addSide(paati.call, id, 'One more')).toEqual(NOT_FOUND)
  }
  const diya = await relativeIn(world, circle, 'Diya')
  expect(await wordsIn(diya.call, threadId)).toEqual([ASKED, TOLD, 'I had no umbrella.'])
})
