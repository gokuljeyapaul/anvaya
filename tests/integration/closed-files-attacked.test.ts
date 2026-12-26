import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PASSWORD } from '../support/circles'
import type { Someone } from '../support/circles'
import { closeAccount } from '../support/closing'
import { daysPass, everything } from '../support/housekeeping'
import { sends } from '../support/media'
import { must } from '../support/people'
import {
  badPicture,
  mark,
  NOT_FOUND,
  picturePost,
  postOf,
  report,
  safeFamily,
  seeReports,
  takeBackReport,
} from '../support/safety'
import type { SafeFamily } from '../support/safety'
import { sharedTwice } from '../support/strangers'
import { changePost, deletePost, seePost, seeTimeline, sharePost, unsharePost, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })
const GREETING = 'Good morning with flowers'
/** Fine by the usual mark, and not by the strictest. */
const NOT_CLEARLY = `a child at the beach ${mark('child_sexual', 0.04)}`

let family: SafeFamily
beforeEach(async () => {
  family = await safeFamily()
})
afterEach(() => {
  vi.restoreAllMocks()
})
const saysSo = async (who: Someone, id: string) => {
  must(await report(who.call, postOf(id), 'child_sexual'))
  await family.world.settle()
}
/** Whether somebody can open the picture in a post. */
async function opensPicture(who: Someone, id: string): Promise<boolean> {
  const { media } = must(await seePost(who.call, id)) as unknown as { media: { id: string }[] }
  return (await who.call('seeMedia', { mediaId: media[0]?.id ?? '' })).ok
}

describe('a file that has to be closed', () => {
  it('stays closed for good when the two who said so close their accounts', async () => {
    const { world, meera } = family
    const { strangers, ours, theirs } = await sharedTwice(family, GREETING)
    await saysSo(meera, ours)
    await saysSo(strangers.ravi, theirs)
    for (const { call } of [meera, strangers.ravi]) must(await closeAccount(call, { password: PASSWORD }))
    const after = await strangers.share(GREETING)
    await world.settle()
    expect(must(await seePost(strangers.lakshmi.call, after))).toMatchObject({ check: { status: 'held' } })
  })

  it('is closed elsewhere too when storage didn’t answer at the moment of the report', async () => {
    const { world, meera } = family
    const { strangers, ours, theirs } = await sharedTwice(family, NOT_CLEARLY)
    const reading = vi.spyOn(world.files, 'read').mockRejectedValue(new Error('Storage is down'))
    await saysSo(meera, ours)
    reading.mockRestore()
    for (let i = 0; i < 2; i += 1) {
      await daysPass(world, 1)
      await world.tick()
    }
    expect(await seePost(strangers.ravi.call, theirs)).toEqual(NOT_FOUND)
  })

  it('doesn’t come back to the same circle when its author sends it once more', async () => {
    const { world, meera, appa } = family
    const { postId } = await picturePost(family, GREETING)
    await saysSo(meera, postId)
    expect(await seePost(appa.call, postId)).toEqual(NOT_FOUND)
    const { postId: again } = await picturePost(family, GREETING)
    await world.settle()
    expect(await seePost(appa.call, again)).toEqual(NOT_FOUND)
  })

  it('is the same file when it is sent as a page', async () => {
    const { world, meera } = family
    const { strangers, ours } = await sharedTwice(family, NOT_CLEARLY)
    await saysSo(meera, ours)
    const { lakshmi, ravi, circle } = strangers
    const sending = { kind: 'page', contentType: 'image/jpeg' }
    const mediaId = await sends(world, lakshmi.call, badPicture(NOT_CLEARLY), sending)
    const id = await writes(lakshmi.call, 'Good morning', [circle], { mediaIds: [mediaId] })
    await world.settle()
    expect(await seePost(ravi.call, id)).toEqual(NOT_FOUND)
  })
})

it('a harmless picture opens for strangers again, though the reported post was deleted before anybody could look', async () => {
  const { world, arjun, meera } = family
  const { postId } = await picturePost(family, GREETING)
  world.safety.broken.add('look')
  await saysSo(meera, postId)
  must(await deletePost(arjun.call, postId))
  await daysPass(world, 1)
  world.safety.broken.clear()
  await world.tick()
  await world.settle()
  const { strangers, theirs } = await sharedTwice(family, GREETING)
  await daysPass(world, 1)
  await world.tick()
  must(await seePost(strangers.ravi.call, theirs))
  expect(await opensPicture(strangers.ravi, theirs)).toBe(true)
})

it('one person who reports a copy takes nobody’s own picture away that was never shared', async () => {
  const { world, meera } = family
  const { strangers, ours } = await sharedTwice(family, NOT_CLEARLY)
  const mediaId = await sends(world, strangers.ravi.call, badPicture(NOT_CLEARLY), { contentType: 'image/jpeg' })
  const opens = async () => (await strangers.ravi.call('seeMedia', { mediaId })).ok
  expect(await opens()).toBe(true)
  await saysSo(meera, ours)
  expect(await opens()).toBe(true)
})

it('what was taken back opens when it is shared again, also when a report of it was taken back meanwhile', async () => {
  const { world, arjun, meera, appa, circle } = family
  const id = await writes(arjun.call, 'At the lake', [circle])
  await world.settle()
  must(await report(meera.call, postOf(id), 'other'))
  world.safety.broken.add('look')
  must(await changePost(arjun.call, id, { text: 'At the lake in May' }))
  must(await unsharePost(arjun.call, id, circle))
  await daysPass(world, 1)
  await world.tick()
  expect((await everything(world)).safety_check?.filter((row) => row.includes('taken_back'))).toHaveLength(1)
  const [reported] = must(await seeReports(meera.call)).items
  must(await takeBackReport(meera.call, reported?.id ?? ''))
  world.safety.broken.clear()

  must(await sharePost(arjun.call, id, circle))
  await world.settle()
  must(await seeTimeline(arjun.call))
  must(await seePost(appa.call, id))
})
