import { expect } from 'vitest'
import { createChild } from './children'
import type { Someone } from './circles'
import type { Family } from './family'
import { allowAi, showsPage, startDraft } from './letter-drafts'
import { writeToAll } from './letters'
import { createMemory } from './memories'
import { must } from './people'
import { askFor } from './readings'
import { answerTo, expectNowhere, isForAdmins, REQUESTS } from './requests'
import type { World } from './world'

/** One of everything that a family has, by the name its id has in an address. */
export async function idsIn(world: World, family: Family) {
  const { arjun, meera, circle, threadId, storyId, postId, pictureId } = family
  await allowAi(arjun)
  return {
    circleId: circle.id,
    personId: meera.id,
    threadId,
    turnId: storyId,
    postId,
    mediaId: pictureId,
    letterId: must(await writeToAll(arjun, circle, 'The mangoes came.')).id,
    memoryId: must(await createMemory(arjun, { title: 'The secret beach', circleIds: [circle.id] })).id,
    childId: must(await createChild(arjun, circle)).id,
    draftId: must(await startDraft(arjun, [await showsPage(world, arjun)])).id,
    readingId: must(await askFor(arjun, circle, { what: { kind: 'story', turnId: storyId }, language: 'ta-IN' })).id,
    language: 'ta-IN',
  }
}

/** Asks for all that can be read, also what is added later, and gives back every answer that isn't a refusal. */
export async function everythingReadBy(world: World, call: Someone['call'], ids: Record<string, string>) {
  const told: string[] = []
  for (const [name, { asks }] of Object.entries(REQUESTS)) {
    if (!asks.startsWith('GET ')) continue
    if (isForAdmins(name)) {
      await expectNowhere(world, call, name, { caseId: crypto.randomUUID() })
      continue
    }
    const unknown = [...asks.matchAll(/:(\w+)/g)].map(([, param = '']) => param).filter((param) => !(param in ids))
    expect(unknown, name).toEqual([])
    const answer = await answerTo(world, call, name, ids)
    if (answer.ok) told.push(`${name} ${await answer.text()}`)
  }
  return told
}
