import type { Circle } from '@anvaya/shared'
import { beforeEach, expect, it, vi } from 'vitest'
import { createChild, letsIn, KAVYA, removeChild, withAChild } from '../support/children'
import type { Household } from '../support/children'
import { leaveCircle, PASSWORD, relativeIn, removeMember, setRole, startAlone } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount, closeCircle } from '../support/closing'
import { everything } from '../support/housekeeping'
import { seeLetter, sendLetter } from '../support/letters'
import { wav } from '../support/made/wav'
import { sends } from '../support/media'
import { must } from '../support/people'
import { createPost, seeChildPosts, seePost, seePosts } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 30_000 })

let world: World
let family: Household
let cousins: Circle
let kavya: Someone
let postId: string
let letterId: string
let recording: string

/** A post with her voice, for the family and the cousins, and a letter to the cousins. */
beforeEach(async () => {
  world = await createWorld()
  family = await withAChild(world)
  const { meera, circle, child } = family
  cousins = must(await startAlone(meera.call, 'Cousins'))
  kavya = await relativeIn(world, cousins, 'Kavya')
  await letsIn(meera.call, child.id, cousins)
  recording = await sends(world, meera.call, wav(5), { kind: 'voice', contentType: 'audio/wav' })
  const post = { text: 'She sang', mediaIds: [recording], circleIds: [circle.id, cousins.id], forChildId: child.id }
  postId = must(await createPost(meera.call, post)).id
  const letter = { to: 'everyone', text: 'She says hello', forChildId: child.id } as const
  letterId = must(await sendLetter(meera.call, cousins, letter)).id
  expect(must(await seePost(kavya.call, postId)).forChild).toEqual({ name: KAVYA.name })
})
const childLeft = async () => {
  const rows = Object.values(await everything(world)).flat()
  return rows.filter((row) => row.includes(family.child.id) || row.includes(KAVYA.name))
}

it.each<[string, () => Promise<unknown>]>([
  ['removes the profile', () => removeChild(family.meera.call, family.child.id)],
  ['leaves the circle', () => leaveCircle(family.meera.call, family.circle)],
  ['is taken out', () => removeMember(family.arjun.call, family.circle, family.meera.id)],
  ['stops being a core member', () => setRole(family.arjun.call, family.circle, family.meera.id, 'member')],
  [
    'sees the circle close',
    () => closeCircle(family.arjun.call, family.circle, family.circle.name, { password: PASSWORD }),
  ],
])('when the adult %s, what they posted stays theirs, and no copy of the nickname is left', async (_how, goes) => {
  expect(await goes()).toMatchObject({ ok: true })
  await world.settle()
  for (const { call } of [family.meera, kavya]) {
    const [post, letter] = [must(await seePost(call, postId)), must(await seeLetter(call, letterId))]
    expect(post).toMatchObject({
      text: 'She sang',
      author: { name: 'Meera' },
      media: [{ id: recording }],
      changed: false,
    })
    expect(letter.text).toBe('She says hello')
    for (const seen of [post, letter]) expect(seen).not.toHaveProperty('forChild')
  }
  expect(must(await seePosts(family.meera.call)).items.map(({ id }) => id)).toEqual([postId])
  expect(await childLeft()).toEqual([])
  expect(await seeChildPosts(family.meera.call, family.child.id)).toEqual({ ok: false, error: 'not_found' })
  expect(world.problems).toEqual([])
})

it('when the adult closes their account, all of it goes with them', async () => {
  // Somebody has to run the cousins after her.
  must(await setRole(family.meera.call, cousins, kavya.id, 'core'))
  must(await closeAccount(family.meera.call, { password: PASSWORD }))
  await world.settle()
  expect(await seePost(kavya.call, postId)).toEqual({ ok: false, error: 'not_found' })
  expect(await childLeft()).toEqual([])
  expect(world.problems).toEqual([])
})

it('a new profile by the same nickname brings nothing back', async () => {
  const { meera, circle, child } = family
  must(await removeChild(meera.call, child.id))
  const again = must(await createChild(meera.call, circle))
  expect(must(await seePost(meera.call, postId))).not.toHaveProperty('forChild')
  expect(must(await seeChildPosts(meera.call, again.id)).items).toEqual([])
})
