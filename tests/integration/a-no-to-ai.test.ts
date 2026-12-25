import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { handedOver, seeStory } from '../support/children'
import { allowsAi } from '../support/helper'
import { appaJoins, appaTellsAStory, arjunAsksAppa, ask, must, QUESTION, storyIn, appaIn } from '../support/people'
import type { Asked } from '../support/people'
import { newPerson, relativeIn, send } from '../support/circles'
import { WEBM } from '../support/made/voices'
import { letWordGo, ourWords } from '../support/words'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** All that AI has made of what anybody said. */
const madeIn = async (world: World) =>
  (await world.db.query<{ row: string }>('select to_jsonb(derived)::text as row from derived order by 1')).rows

/** Says no the moment this is paid for, while the answer is still on its way. Gives back what had been made by then. */
function saysNoDuring(world: World, paid: string) {
  const { calls } = world.ai
  const said: { made: Promise<unknown> | null } = { made: null }
  calls.push = (...names: string[]) => {
    for (const name of names) calls[calls.length] = name
    if (names.includes(paid) && !said.made) {
      const no = world.db.exec(`update consent set granted = false where kind = 'ai_processing'`)
      said.made = Promise.all([no, madeIn(world)]).then(([, made]) => made)
    }
    return calls.length
  }
  return said
}

describe('a no that comes while AI is at work', () => {
  let world: World
  beforeEach(async () => {
    world = await createWorld()
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  it.each(['transcribe', 'translate', 'suggest', 'transliterate', 'judge', 'direct'])(
    'is asked for again before anything else is sent, and what arrives late is not kept: %s',
    async (paid) => {
      await appaTellsAStory(world)
      const no = saysNoDuring(world, paid)
      await world.settle()
      await world.tick()
      expect(no.made, `${paid} was never called`).not.toBeNull()
      expect(world.ai.calls.slice(world.ai.calls.indexOf(paid) + 1)).toEqual([])
      expect(await madeIn(world)).toEqual(await no.made)
    },
  )

  it.each(['translate', 'read_aloud'])('does the same for a question that is read aloud: %s', async (paid) => {
    const { arjun, circle } = await arjunAsksAppa(world)
    await allowsAi(arjun)
    const no = saysNoDuring(world, paid)
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
    must(await ask(arjun, question))
    await world.settle()
    await world.tick()
    expect(no.made, `${paid} was never called`).not.toBeNull()
    expect(world.ai.calls.slice(world.ai.calls.indexOf(paid) + 1)).toEqual([])
    expect(await madeIn(world)).toEqual([])
    expect([...world.files.stored]).toEqual([])
  })

  it('keeps no transcript that was already paid for', async () => {
    const asked = await appaTellsAStory(world)
    const fetchTranscript = world.ai.speech.fetchTranscript.bind(world.ai.speech)
    world.ai.speech.fetchTranscript = async (id) => {
      await world.db.exec(`update consent set granted = false where kind = 'ai_processing'`)
      return fetchTranscript(id)
    }
    await world.settle()
    expect(await madeIn(world)).toEqual([])
    expect((await storyIn(asked)).understanding?.transcript ?? null).toBeNull()
  })
})

describe('a no afterwards', () => {
  let world: World
  let asked: Asked
  let appa: Call
  beforeEach(async () => {
    world = await createWorld()
    asked = await appaTellsAStory(world)
    await world.settle()
    appa = await appaJoins(world, asked)
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const saysNo = async () => {
    await allowsAi(appa, false)
    await world.settle()
  }

  it('deletes all that AI made of his stories, and leaves the story itself', async () => {
    const { id } = await storyIn(asked)
    const before = [...world.files.stored]
    expect((await madeIn(world)).length).toBeGreaterThan(3)
    await saysNo()
    expect(await madeIn(world)).toEqual([])
    for (const viewer of [asked.arjun, appa]) {
      const { turns } = must(await viewer('seeThread', { threadId: asked.thread.id }))
      expect(turns.find((turn) => turn.id === id)?.understanding).toBeNull()
      expect(must(await viewer('seeShow', { turnId: id }))).toEqual({ status: 'not_offered', scenes: [] })
      const { url } = must(await viewer('play', { turnId: id }))
      expect((await world.files.open(url))?.bytes.length).toBeGreaterThan(0)
    }
    expect([...world.files.stored]).toEqual(before)
  })

  it('leaves a show that was shared with nothing to show', async () => {
    const { id } = await storyIn(asked)
    must(await asked.arjun('directShow', { turnId: id, status: 'approved', keepScenes: [0] }))
    await saysNo()
    expect(must(await asked.arjun('seeShow', { turnId: id }))).toMatchObject({ scenes: [] })
  })

  it('leaves what other people said, and what was made of it', async () => {
    await allowsAi(asked.arjun)
    const question = { circleId: asked.circle.id, tellerId: asked.thread.teller.personId, question: QUESTION }
    const { thread } = must(await ask(asked.arjun, { ...question, withoutJoining: false }))
    await world.settle()
    const aloud = [...world.files.stored].filter((path) => path.includes('read-aloud'))
    expect(aloud).toHaveLength(1)
    await saysNo()
    expect([...world.files.stored]).toContain(aloud[0])

    // His own no takes the sound away as well.
    await allowsAi(asked.arjun, false)
    await world.settle()
    expect([...world.files.stored]).not.toContain(aloud[0])
    expect(await madeIn(world)).toEqual([])
    expect(must(await appa('seeThread', { threadId: thread.id })).turns).toHaveLength(1)
  })

  it('leaves the words that somebody kept, just as they were', async () => {
    const { id: turnId } = await storyIn(asked)
    must(await asked.arjun('keepWord', { turnId, word: 1 }))
    const before = must(await ourWords(asked.arjun, asked.circle)).items
    expect(before).toMatchObject([{ turnId, meaning: 'tooth', mine: true }])
    await saysNo()
    expect(must(await ourWords(asked.arjun, asked.circle)).items).toEqual(before)

    // Nobody can keep another one, because nobody can see what he said any more.
    expect((await asked.arjun('keepWord', { turnId, word: 2 })).ok).toBe(false)
    must(await letWordGo(asked.arjun, before[0]?.id ?? ''))
    expect(must(await ourWords(asked.arjun, asked.circle)).items).toEqual([])
  })

  it('can become a yes again, and then it is all made once more', async () => {
    const before = (await storyIn(asked)).understanding
    const { id: turnId } = await storyIn(asked)
    must(await asked.arjun('keepWord', { turnId, word: 1 }))
    const kept = must(await ourWords(asked.arjun, asked.circle)).items
    await saysNo()
    world.ai.calls.length = 0
    for (let i = 0; i < 2; i += 1) {
      await allowsAi(appa)
      await world.settle()
    }
    expect((await storyIn(asked)).understanding).toEqual(before)
    expect(world.ai.calls.filter((call) => call === 'transcribe')).toHaveLength(1)
    expect(must(await ourWords(asked.arjun, asked.circle)).items).toEqual(kept)
  })

  it('takes away nothing when it only says yes a second time', async () => {
    const before = await madeIn(world)
    world.ai.calls.length = 0
    await allowsAi(appa)
    await world.settle()
    expect(await madeIn(world)).toEqual(before)
    expect(world.ai.calls).toEqual([])
  })
})

it('a later yes sends no story that was told with a no', async () => {
  const world = await createWorld()
  const asked = await arjunAsksAppa(world)
  const link = world.browser(asked.linkUrl)
  const { audioId, uploadUrl } = must(await link('startAnswerUpload', WEBM))
  world.upload(uploadUrl)
  must(await link('answer', { audioId, aiAllowed: false }))
  const appa = await appaJoins(world, asked)
  await allowsAi(appa)
  await world.settle()
  await world.tick()
  expect(world.ai.calls).toEqual([])
  expect((await storyIn(asked)).understanding).toBeNull()
})

it("a no from the teller closes his story on a child's shelf", async () => {
  const world = await createWorld()
  const family = await handedOver(world)
  must(await seeStory(family.phone, family.storyId))
  // Appa has joined since, and it is his to say.
  const appa = await newPerson(world, 'Raman')
  await world.db.query('update turn set author_id = $1 where id = $2', [appa.id, family.storyId])
  await allowsAi(appa.call)
  await world.settle()
  must(await seeStory(family.phone, family.storyId))
  await allowsAi(appa.call, false)
  await world.settle()
  expect(await seeStory(family.phone, family.storyId)).toEqual({ ok: false, error: 'not_found' })
  expect(world.problems).toEqual([])
})

/** Speech services spell the names they are told. What somebody privately calls somebody is nobody else's to know. */
describe('the names that go along with a recording', () => {
  it('are those that the two people in that thread use', async () => {
    const world = await createWorld()
    const asked = await arjunAsksAppa(world)
    const meera = await relativeIn(world, asked.circle, 'Meera')
    const kavya = await relativeIn(world, asked.circle, 'Kavya')
    const calls = async (call: Call, personId: string, callName: string) =>
      must(await send(call, 'changeRelationship', { circleId: asked.circle.id, personId, callName }))
    await calls(meera.call, kavya.id, 'The one who owes me money')
    await calls(meera.call, asked.thread.teller.personId, 'Grumpy')
    await calls(asked.arjun, kavya.id, 'Kutti')
    const names: string[] = []
    const startTranscription = world.ai.speech.startTranscription.bind(world.ai.speech)
    world.ai.speech.startTranscription = (input) => {
      names.push(...input.names)
      return startTranscription(input)
    }
    const link = world.browser(asked.linkUrl)
    const { audioId, uploadUrl } = must(await link('startAnswerUpload', WEBM))
    world.upload(uploadUrl)
    must(await link('answer', { audioId, aiAllowed: true }))
    await world.settle()
    expect(names).toEqual(expect.arrayContaining(['Appa', 'Kutti', 'Arjun', 'Raman']))
    for (const secret of ['The one who owes me money', 'Grumpy']) expect(names).not.toContain(secret)
  })
})
