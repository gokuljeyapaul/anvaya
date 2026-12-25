import { expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { createChild, KAVYA, updateChild } from '../support/children'
import { membersOf, PASSWORD, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { daysPass } from '../support/housekeeping'
import { has, seeLetter, writeTo } from '../support/letters'
import { jpeg } from '../support/made/jpeg'
import { wav } from '../support/made/wav'
import { sends } from '../support/media'
import { changeMemory, createMemory, put, seeMemory } from '../support/memories'
import { must } from '../support/people'
import { BAD, CHILD, holdBack, mark, NOT_FOUND, picturePost, postOf, report, safeFamily } from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { changePost, deletePost, seePost, sharePost, unsharePost, writes } from '../support/timelines'

const HOME = { language: 'en-IN', city: null, timeZone: null } as const
const pictureOf = async (call: Call, circle: SafeFamily['circle'], { id }: Pick<Someone, 'id'>) =>
  (await membersOf(call, circle)).find((one) => one.id === id)?.pictureId
async function looksAgain({ world }: Pick<SafeFamily, 'world'>) {
  await world.settle()
  await daysPass(world, 1)
  await world.tick()
}
async function withPicture({ world, arjun }: SafeFamily) {
  const pictureId = await sends(world, arjun.call, jpeg(), { contentType: 'image/jpeg' })
  must(await updateProfile(arjun.call, { ...HOME, name: 'Arjun', pictureId }))
  await world.settle()
  const { rows } = await world.db.query<{ path: string }>('select path from media where id = $1', [pictureId])
  return { pictureId, path: rows[0]?.path }
}

it('an intimate picture stays closed when its author changes only the words beside it', async () => {
  const family = await safeFamily()
  const { arjun, meera, appa } = family
  const { postId } = await picturePost(family, 'the garden')
  must(await report(meera.call, postOf(postId), 'intimate'))
  must(await changePost(arjun.call, postId, { text: 'Look at this!' }))
  await looksAgain(family)
  expect(await seePost(appa.call, postId)).toEqual(NOT_FOUND)
})

it('so it does in a memory that only gets another title', async () => {
  const family = await safeFamily()
  const { world, arjun, meera, appa, circle } = family
  const mediaId = await sends(world, arjun.call, jpeg({ seen: 'the garden' }), { contentType: 'image/jpeg' })
  const things = [put('media', mediaId)]
  const { id } = must(await createMemory(arjun.call, { title: 'Album', things, circleIds: [circle.id] }))
  await world.settle()
  must(await seeMemory(appa.call, id))
  must(await report(meera.call, { kind: 'memory', id }, 'intimate'))
  must(await changeMemory(arjun.call, id, { title: 'Our album', things }))
  await looksAgain(family)
  expect(await seeMemory(appa.call, id)).toEqual(NOT_FOUND)
})

it('and so does a picture of a person that two reported, when only the name changes', async () => {
  const family = await safeFamily()
  const { world, arjun, meera, appa } = family
  const { pictureId } = await withPicture(family)
  for (const { call } of [meera, appa]) must(await report(call, { kind: 'person', id: arjun.id }, 'intimate'))
  must(await updateProfile(arjun.call, { ...HOME, name: 'Arjun Raman', pictureId }))
  await looksAgain(family)
  // The two who reported it don't see it anyway, but anybody else would.
  const { rows } = await world.db.query('select picture_id as picture from person where id = $1', [arjun.id])
  expect(rows).toEqual([{ picture: null }])
})

it('a picture reported as sexual with a child can’t be deleted and shared anew by its author, unless it is clearly fine', async () => {
  const family = await safeFamily()
  const { arjun, meera, appa } = family
  const doubtful = `the garden ${mark('child_sexual', 0.04)}`
  const { postId } = await picturePost(family, doubtful)
  must(await report(meera.call, postOf(postId), 'child_sexual'))
  must(await deletePost(arjun.call, postId))
  const again = await picturePost(family, doubtful)
  await looksAgain(family)
  expect(await seePost(appa.call, again.postId)).toEqual(NOT_FOUND)
})

it('a picture of a person that two report as sexual with a child is kept, whatever its owner does', async () => {
  const family = await safeFamily()
  const { world, arjun, meera, appa, circle } = family
  const { path } = await withPicture(family)
  expect(await pictureOf(appa.call, circle, arjun)).not.toBeNull()
  for (const { call } of [meera, appa]) must(await report(call, { kind: 'person', id: arjun.id }, 'child_sexual'))
  must(await updateProfile(arjun.call, { ...HOME, name: 'Arjun', pictureId: null }))
  await daysPass(world, 400)
  await world.cleanUp()
  expect([...world.files.stored]).toContain(path)
})

it('whoever reported something can still say that it is more serious', async () => {
  const { world, arjun, meera, appa, circle } = await safeFamily()
  const id = await writes(arjun.call, 'At the beach', [circle])
  must(await report(meera.call, postOf(id), 'other'))
  must(await report(meera.call, postOf(id), 'child_sexual'))
  await world.settle()
  expect(await seePost(appa.call, id)).toEqual(NOT_FOUND)
})

it('what was written after it was no longer shared goes to no service', async () => {
  const { world, arjun, circle } = await safeFamily()
  world.safety.broken.add('look')
  const id = await writes(arjun.call, 'For everybody', [circle])
  await world.settle()
  must(await unsharePost(arjun.call, id, circle))
  must(await changePost(arjun.call, id, { text: 'Only for myself' }))
  world.safety.broken.clear()
  world.safety.asked = []
  for (let day = 0; day < 2; day++) {
    await daysPass(world, 1)
    await world.tick()
  }
  expect(world.safety.asked.map(({ content }) => content)).not.toContain('Only for myself')
})

it('a child case still names whoever closed their account before the look had ended', async () => {
  const family = await safeFamily()
  const { world, meera, circle } = family
  const letGo = holdBack(family)
  await writes(meera.call, `Words ${CHILD}`, [circle])
  must(await closeAccount(meera.call, { password: PASSWORD }))
  letGo()
  await looksAgain(family)
  const { rows } = await world.db.query('select author_id, author_name from child_case')
  expect(rows).toEqual([{ author_id: meera.id, author_name: 'Meera' }])
})

it('correcting a word doesn’t close an old post for good because nobody had counted its recording', async () => {
  const family = await safeFamily()
  const { world, arjun, appa, circle } = family
  const mediaId = await sends(world, arjun.call, wav(5), { kind: 'voice', contentType: 'audio/wav' })
  const id = await writes(arjun.call, 'How we cmae here', [circle], { mediaIds: [mediaId] })
  await world.settle()
  // As the change to the database leaves whatever was there before it.
  await world.db.exec(`update media set seconds = null; update safety_check set content = ''; delete from safety_look`)
  must(await seePost(appa.call, id))
  must(await changePost(arjun.call, id, { text: 'How we came here' }))
  await looksAgain(family)
  must(await seePost(appa.call, id))
})

it('nothing gets past the look by leaving a circle and coming back with other words', async () => {
  const { world, arjun, appa, circle } = await safeFamily()
  const id = await writes(arjun.call, 'At the beach', [circle])
  await world.settle()
  must(await unsharePost(arjun.call, id, circle))
  must(await changePost(arjun.call, id, { text: `Now this ${BAD}` }))
  must(await sharePost(arjun.call, id, circle))
  await world.settle()
  expect(await seePost(appa.call, id)).toEqual(NOT_FOUND)
})

it('a child’s nickname goes to no look, so a new one closes nothing', async () => {
  const { world, arjun, appa, circle } = await safeFamily()
  const child = must(await createChild(arjun.call, circle, KAVYA))
  const theirs = await writes(arjun.call, 'Her first drawing', [circle], { forChildId: child.id })
  await world.settle()
  must(await seePost(appa.call, theirs))
  must(await updateChild(arjun.call, child.id, { ...KAVYA, name: `Kavya ${BAD}` }))
  await world.settle()
  must(await seePost(appa.call, theirs))
  expect(world.safety.asked.map(({ content }) => content)).toEqual(['Her first drawing'])
})

it('a letter for later is held when it lands, too', async () => {
  let ahead = 0
  const now = () => new Date(Date.now() + ahead * 86_400_000)
  const { world, arjun, meera, circle } = await safeFamily({ now })
  const at = new Date(Date.now() + 3 * 86_400_000).toISOString()
  const { id } = must(await writeTo(arjun.call, circle, meera, `Later ${BAD}`, { at }))
  await world.settle()
  ahead = 4
  await world.tick()
  expect(await seeLetter(meera.call, id)).toEqual(NOT_FOUND)
  expect(await has(meera.call)).toEqual({ letters: [], coming: 0 })
  expect(world.email.sent.filter(({ to }) => to === 'meera@example.com')).toEqual([])
})
