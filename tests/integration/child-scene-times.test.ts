import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hashToken } from '../../api/src/access/secret-token'
import { TOOTH_SHOW } from '../../api/src/integrations/fake'
import { approves, openView, previewFor, seeShelf, seeStory, shelves, withAChild } from '../support/children'
import type { Household } from '../support/children'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

/** Puppets follow the voice, so a child's scenes say when each begins. */
vi.setConfig({ testTimeout: 30_000 })

let world: World
let family: Household
beforeEach(async () => {
  world = await createWorld()
  family = await withAChild(world)
  await approves(family, [0, 1])
})
afterEach(() => {
  expect(world.problems).toEqual([])
})
const [first, second] = TOOTH_SHOW.scenes as [object, object]
const scenes = async () => {
  const { meera, child, storyId } = family
  return must(await previewFor(meera.call, child.id, storyId)).story.scenes
}
const changeWords = (content: string) =>
  world.db.query(`update derived set content = ${content} where kind = 'transcript' and turn_id = $1`, [family.storyId])

it('each says when its first word is said, for the adult who looks and for the child', async () => {
  const { meera, child, storyId } = family
  // The second one begins with the fifth word.
  const both = [
    { ...first, startMs: 0 },
    { ...second, startMs: 2000 },
  ]
  expect(await scenes()).toEqual(both)
  await shelves(meera.call, child.id, storyId)
  must(await openView(meera.call, child.id))
  expect(must(await seeStory(meera.call, storyId)).scenes).toEqual(both)
})

it('one that is left alone keeps its own time', async () => {
  await approves(family, [1])
  expect(await scenes()).toEqual([{ ...second, startMs: 2000 }])
})

it('says nothing where no time is known', async () => {
  await changeWords(`jsonb_set(content, '{words}', (content -> 'words') - 4 - 4)`)
  expect(await scenes()).toEqual([{ ...first, startMs: 0 }, second])
  await world.db.query(`delete from derived where kind = 'transcript' and turn_id = $1`, [family.storyId])
  expect(await scenes()).toEqual([first, second])
})

it('gives nothing else about the words', async () => {
  const { meera, child, storyId } = family
  const { story } = must(await previewFor(meera.call, child.id, storyId))
  expect(Object.keys(story).toSorted()).toEqual(['expiresAt', 'from', 'scenes', 'title', 'turnId', 'url'])
  for (const scene of story.scenes)
    expect(Object.keys(scene).toSorted()).toEqual(Object.keys({ ...first, startMs: 0 }).toSorted())
  expect(JSON.stringify(story)).not.toContain('endMs')
})

it('closes no story that was put on a shelf before there were times', async () => {
  const { meera, child, storyId } = family
  await shelves(meera.call, child.id, storyId)
  const { story } = must(await previewFor(meera.call, child.id, storyId))
  const { kind, mood } = TOOTH_SHOW
  const before = await hashToken(JSON.stringify([story.from, kind, mood, await approvedScenes()]))
  await world.db.query('update child_shelf set seen = $1', [before])
  expect(must(await seeShelf(meera.call, child.id)).items).toMatchObject([{ turnId: storyId, isOpen: true }])
})

/** As they are kept, with their fields in that order. */
async function approvedScenes(): Promise<unknown> {
  const { rows } = await world.db.query<{ content: unknown }>(
    `select content from derived where kind = 'scenes' and turn_id = $1`,
    [family.storyId],
  )
  return rows[0]?.content
}
