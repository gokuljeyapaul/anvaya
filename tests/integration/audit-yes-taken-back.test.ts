import { beforeEach, expect, it } from 'vitest'
import { allowsAi } from '../support/helper'
import { relativeIn, send } from '../support/circles'
import { appaJoins, appaTellsAStory, must, storyIn } from '../support/people'
import type { Asked } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** Security audit. These pass while the hole is open: they describe what happens today. */

let world: World
let asked: Asked
beforeEach(async () => {
  world = await createWorld()
  asked = await appaTellsAStory(world)
})
const takesBackHisYes = () => world.db.exec(`update consent set granted = false where kind = 'ai_processing'`)

it('TODAY: the whole story is sent again after his no, when it comes while the judge is reading', async () => {
  const story = world.ai.judge.story.bind(world.ai.judge)
  world.ai.judge.story = async (transcript) => {
    const judged = await story(transcript)
    await takesBackHisYes()
    world.ai.calls.push('NO')
    return judged
  }
  await world.settle()
  expect(world.ai.calls.slice(world.ai.calls.indexOf('NO'))).toEqual(['NO', 'direct'])
})

it('TODAY: a transcript that arrives after his no is kept, and shown to the family', async () => {
  const fetchTranscript = world.ai.speech.fetchTranscript.bind(world.ai.speech)
  world.ai.speech.fetchTranscript = async (id) => {
    await takesBackHisYes()
    return fetchTranscript(id)
  }
  await world.settle()
  expect((await storyIn(asked)).understanding?.transcript).toEqual(world.ai.transcript)
})

it('TODAY: after his no, what AI had made of his story stays for everybody who could see it', async () => {
  await world.settle()
  const appa = await appaJoins(world, asked)
  await allowsAi(appa, false)
  await world.settle()
  const { understanding } = await storyIn(asked)
  expect(understanding?.transcript).toEqual(world.ai.transcript)
  expect(understanding?.translation).not.toEqual([])
  const { rows } = await world.db.query<{ kind: string }>('select kind from derived order by kind')
  expect(rows.map(({ kind }) => kind)).toEqual(expect.arrayContaining(['scenes', 'transcript', 'translation']))
})

it('TODAY: a private name for somebody who never said yes to AI goes to the speech service', async () => {
  const fresh = await createWorld()
  const told = await appaTellsAStory(fresh)
  // The transcription has already begun with the names there were, so it is begun once more.
  const meera = await relativeIn(fresh, told.circle, 'Meera')
  const kavya = await relativeIn(fresh, told.circle, 'Kavya')
  must(
    await send(meera.call, 'changeRelationship', {
      circleId: told.circle.id,
      personId: kavya.id,
      callName: 'The one who owes me money',
    }),
  )
  const names: string[] = []
  const startTranscription = fresh.ai.speech.startTranscription.bind(fresh.ai.speech)
  fresh.ai.speech.startTranscription = (input) => {
    names.push(...input.names)
    return startTranscription(input)
  }
  await fresh.db.exec(`update job set status = 'waiting', attempts = 0, started_at = null, external_id = null`)
  await fresh.tick()
  expect(names).toContain('The one who owes me money')
  expect(names).toContain('Kavya')
})
