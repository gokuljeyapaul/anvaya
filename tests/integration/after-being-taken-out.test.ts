import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Circle } from '@anvaya/shared'
import { closeAccount } from '../support/closing'
import { leaveCircle, newPerson, PASSWORD, relativeIn, removeMember, setRole, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { beforeAppaJoins, joinsAsAppa, memberSeenBy } from '../support/confirming'
import { aFamily } from '../support/family'
import { letterWorld } from '../support/letters'
import type { LetterWorld } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { WEBM } from '../support/made/voices'
import { sends } from '../support/media'
import {
  changeMemory,
  createMemory,
  deleteMemory,
  seeCircleMemories,
  seeMemory,
  unshareMemory,
} from '../support/memories'
import { appaIn, appaTellsAStory, ARJUN, arjunStartsACircle, ask, must, QUESTION } from '../support/people'
import { everythingReadBy, idsIn } from '../support/reading-everything'
import { changePost, deletePost, seePost, seesIn, unsharePost, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 30_000 })
const REFUSED = { ok: false, error: 'left_circle' }
const UNUSABLE = { ok: false, error: 'link_unusable' }
const SORRY = 'You will all be sorry'

let world: LetterWorld
beforeEach(async () => {
  world = await letterWorld()
})
afterEach(() => {
  expect(world.problems).toEqual([])
})

/** SPEC 8.5 and 13.5. */
it('nothing of the circle can be read, whatever is asked', async () => {
  const family = await aFamily(world)
  const { arjun, circle } = family
  const ravi = await relativeIn(world, circle, 'Ravi')
  const ids = await idsIn(world, family)
  // It was a real look.
  expect((await everythingReadBy(world, ravi.call, ids)).length).toBeGreaterThan(20)
  must(await removeMember(arjun, circle, ravi.id))
  const told = (await everythingReadBy(world, ravi.call, ids)).join('\n')
  for (const secret of [circle.id, circle.name, 'Meera', 'The beach at last', 'secret beach', ids.threadId]) {
    expect(told, secret).not.toContain(secret)
  }
})

describe.each(['taken out', 'gone by himself'])('what Ravi had shared, once he is %s', (how) => {
  let arjun: Someone
  let ravi: Someone
  let circle: Circle
  let postId: string
  let memoryId: string

  beforeEach(async () => {
    arjun = await newPerson(world, 'Arjun')
    circle = must(await startAlone(arjun.call, 'Raman family'))
    ravi = await relativeIn(world, circle, 'Ravi')
    postId = await writes(ravi.call, 'Happy Pongal', [circle])
    memoryId = must(await createMemory(ravi.call, { title: 'Pongal', circleIds: [circle.id] })).id
    must(await (how === 'taken out' ? removeMember(arjun.call, circle, ravi.id) : leaveCircle(ravi.call, circle)))
  })

  it('stays as it was: he can’t use it to go on speaking to them', async () => {
    const id = await sends(world, ravi.call, jpeg(), { contentType: 'image/jpeg' })
    const things = [{ kind: 'media', id }]
    expect.soft(await changePost(ravi.call, postId, { text: SORRY })).toEqual(REFUSED)
    expect.soft(await changeMemory(ravi.call, memoryId, { title: SORRY, things })).toEqual(REFUSED)
    expect.soft(await seesIn(arjun.call, circle)).toEqual(expect.arrayContaining(['Happy Pongal']))
    expect.soft(must(await seeCircleMemories(arjun.call, circle)).items).toMatchObject([{ title: 'Pongal' }])
    expect.soft(must(await seeMemory(arjun.call, memoryId)).things).toEqual([])
  })

  it('can still be deleted by him', async () => {
    must(await deletePost(ravi.call, postId))
    must(await deleteMemory(ravi.call, memoryId))
    expect(await seesIn(arjun.call, circle)).toEqual([])
    expect(must(await seeCircleMemories(arjun.call, circle)).items).toEqual([])
  })

  it('is his to change once he has taken it away from them, also when others still see it', async () => {
    const cousins = must(await startAlone(ravi.call, 'Cousins'))
    must(await ravi.call('sharePost', { postId: postId, circleId: cousins.id }))
    expect.soft(await changePost(ravi.call, postId, { text: SORRY })).toEqual(REFUSED)
    must(await unsharePost(ravi.call, postId, circle))
    must(await unshareMemory(ravi.call, memoryId, circle))
    must(await changePost(ravi.call, postId, { text: 'Happy new year' }))
    must(await changeMemory(ravi.call, memoryId, { title: 'New year' }))
    expect(await seesIn(ravi.call, cousins)).toEqual(['Happy new year'])
    expect(await seePost(arjun.call, postId)).toEqual({ ok: false, error: 'not_found' })
  })
})

/** SPEC 2.1 and 3. Only whoever runs a circle may let somebody answer without joining, so the link ends with that. */
describe('a private link', () => {
  const WAYS: Record<string, (arjun: Someone['call'], meera: Someone, circle: Circle) => Promise<{ ok: boolean }>> = {
    'is taken out': (arjun, meera, circle) => removeMember(arjun, circle, meera.id),
    leaves: (_, meera, circle) => leaveCircle(meera.call, circle),
    'no longer runs the circle': (arjun, meera, circle) => setRole(arjun, circle, meera.id, 'member'),
    'closes her account': (_, meera) => closeAccount(meera.call, { password: PASSWORD }),
  }

  it.each(Object.entries(WAYS))('ends when Meera, who made it, %s', async (_how, goes) => {
    const { arjun, circle } = await arjunStartsACircle(world)
    const meera = await relativeIn(world, circle, 'Meera')
    must(await setRole(arjun, circle, meera.id, 'core'))
    const question = { circleId: circle.id, tellerId: appaIn(circle), question: QUESTION, withoutJoining: true }
    const [meeras, arjuns] = [must(await ask(meera.call, question)), must(await ask(arjun, question))]
    const holder = world.browser(meeras.linkUrl)
    must(await holder('seeQuestion', {}))

    must((await goes(arjun, meera, circle)) as never)
    expect.soft(await holder('seeQuestion', {})).toEqual(UNUSABLE)
    expect.soft(await holder('startAnswerUpload', WEBM)).toEqual(UNUSABLE)
    // Appa can still answer Arjun.
    expect((await world.browser(arjuns.linkUrl)('seeQuestion', {})).ok).toBe(true)
  })

  it.each([
    ['left', (arjun: Someone['call'], circle: Circle) => leaveCircle(arjun, circle)],
    ['closed his account', (arjun: Someone['call']) => closeAccount(arjun, { password: ARJUN.password })],
  ])('that was used still says that the story arrived, once its asker has %s', async (_how, goes) => {
    const { arjun, circle, linkUrl } = await appaTellsAStory(world)
    const meera = await relativeIn(world, circle, 'Meera')
    must(await setRole(arjun, circle, meera.id, 'core'))
    const { rows } = await world.db.query<{ id: string }>(
      'select media.id from media join turn on turn.audio_path = media.path',
    )
    must((await goes(arjun, circle)) as never)
    const audioId = rows[0]?.id as never
    expect(await world.browser(linkUrl)('answer', { audioId, aiAllowed: true })).toMatchObject({ ok: true })
  })
})

it('nobody is shown as the one who invited Appa once they have left', async () => {
  const family = await beforeAppaJoins(world)
  const { arjun, arjunId, meera, circle } = family
  const appa = await joinsAsAppa(world, family)
  expect(await memberSeenBy(meera.call, circle, appa.id)).toMatchObject({
    invitedBy: { personId: arjunId, name: 'Arjun' },
  })
  must(await leaveCircle(arjun, circle))
  expect(await memberSeenBy(meera.call, circle, appa.id)).toMatchObject({ invitedBy: null })
})
