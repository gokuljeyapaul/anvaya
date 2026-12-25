import { expect, it } from 'vitest'
import { TOOTH_STORY } from '../../api/src/integrations/fake/ai'
import { appaAnswers, appaJoins, appaTellsAStory, arjunAsksAppa, must, storyIn } from '../support/people'
import { mark } from '../support/safety'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const ONLY_FOR_THE_CHECK = 'near the well'
const listens = ({ safety, ai }: World) => ({
  forTheCheck: safety.asked.filter(({ pass }) => pass === 'listen').length,
  forTheStory: ai.calls.filter((call) => call === 'transcribe').length,
})
async function isKept({ db }: World, words: string): Promise<boolean> {
  const { rows } = await db.query(
    `select 1 from pg_tables where schemaname = 'public'
        and strpos(query_to_xml('select * from ' || quote_ident(tablename), true, true, '')::text, $1) > 0`,
    [words],
  )
  return rows.length > 0
}

it('with a yes to AI a story is written down once, and the check reads that', async () => {
  const world = await createWorld()
  world.safety.hears = ONLY_FOR_THE_CHECK
  const asked = await appaTellsAStory(world, false)
  await world.settle()
  const { understanding } = await storyIn(asked)
  expect(understanding?.transcript?.words.map(({ text }) => text)).toEqual(TOOTH_STORY.words.map(({ text }) => text))
  expect(listens(world)).toEqual({ forTheCheck: 0, forTheStory: 1 })
  const story = TOOTH_STORY.words.map(({ text }) => text).join(' ')
  expect(world.safety.asked.map(({ content }) => content)).toContain(story)
})

it('when the check then holds it, those words are kept nowhere', async () => {
  const world = await createWorld()
  const word = `Kizhakku${mark('violence', 0.97)}`
  world.ai.transcript = { ...TOOTH_STORY, words: [{ text: word, startMs: 0, endMs: 500 }] }
  const asked = await appaTellsAStory(world, false)
  await world.settle()
  await expect(storyIn(asked)).rejects.toThrow('no story')
  expect(await isKept(world, 'Kizhakku')).toBe(false)
  expect(world.ai.calls).toEqual(['transcribe'])
})

it('without a yes the check’s words are used for nothing else, not even after a later yes', async () => {
  const world = await createWorld()
  world.safety.hears = ONLY_FOR_THE_CHECK
  const asked = await arjunAsksAppa(world)
  await appaAnswers(world, asked.linkUrl, false)
  await world.settle()
  expect(listens(world)).toEqual({ forTheCheck: 1, forTheStory: 0 })
  expect(world.ai.calls).toEqual([])
  expect((await storyIn(asked)).understanding?.transcript ?? null).toBeNull()

  const appa = await appaJoins(world, asked)
  must(await appa('setConsent', { kind: 'ai_processing', granted: true }))
  await world.settle()
  await world.tick()
  expect(await isKept(world, ONLY_FOR_THE_CHECK)).toBe(false)
  expect(JSON.stringify(await storyIn(asked))).not.toContain(ONLY_FOR_THE_CHECK)
})
