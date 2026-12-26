import { describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { calmFamily } from '../support/calm'
import { leaveCircle, seeProfile, send, updateProfile } from '../support/circles'
import { jpeg } from '../support/made/jpeg'
import { M4A } from '../support/made/voices'
import { seeMedia, sends } from '../support/media'
import { appaIn, arjunStartsACircle, ask, must } from '../support/people'
import { unsharePost, writes } from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

vi.setConfig({ testTimeout: 90_000, hookTimeout: 60_000 })

const JPEG = { contentType: 'image/jpeg' }

/** They were just allowed to open it, and before they get the link this happens. */
function justBeforeTheLink(world: World, happens: () => Promise<unknown>): void {
  let hasHappened = false
  world.beforeQuery = async (sql) => {
    if (hasHappened || !sql.includes('insert into file_link')) return
    hasHappened = true
    await happens()
  }
}
const plays = async (world: World, url: string | null | undefined) =>
  typeof url === 'string' && (await world.files.open(url)) !== null

/** What they were given, if anything. */
async function linkTo(call: Call, mediaId: string): Promise<string | null> {
  const seen = await seeMedia(call, mediaId)
  return seen.ok ? seen.data.url : null
}

describe('a link that is asked for at the very moment it may no longer be given', () => {
  it('doesn’t open a picture in a post that is taken back', async () => {
    const { world, arjun, meera, circle } = await calmFamily()
    const mediaId = await sends(world, arjun.call, jpeg(), JPEG)
    const postId = await writes(arjun.call, 'Look', [circle], { mediaIds: [mediaId] })
    await world.settle()
    justBeforeTheLink(world, async () => must(await unsharePost(arjun.call, postId, circle)))
    const link = await linkTo(meera.call, mediaId)
    await world.settle()
    expect(await plays(world, link)).toBe(false)
  })

  it('doesn’t open the face of somebody who leaves the circle', async () => {
    const { world, arjun, meera, circle } = await calmFamily()
    const pictureId = await sends(world, meera.call, jpeg(), JPEG)
    const { name, language, city, timeZone } = must(await seeProfile(meera.call))
    must(await updateProfile(meera.call, { name, language, city, timeZone, pictureId }))
    await world.settle()
    justBeforeTheLink(world, async () => must(await leaveCircle(meera.call, circle)))
    const link = await linkTo(arjun.call, pictureId)
    await world.settle()
    expect(await linkTo(arjun.call, pictureId)).toBeNull()
    expect(await plays(world, link)).toBe(false)
  })

  it('doesn’t play a question whose private link is cancelled', async () => {
    const world = await createWorld()
    const { arjun, circle } = await arjunStartsACircle(world)
    const { audioId, uploadUrl } = must(await arjun('startUpload', M4A))
    world.upload(uploadUrl)
    const { linkUrl, thread } = must(
      await ask(arjun, {
        circleId: circle.id,
        tellerId: appaIn(circle),
        question: { kind: 'audio', audioId },
        withoutJoining: true,
      }),
    )
    await world.settle()
    justBeforeTheLink(world, async () => must(await send(arjun, 'cancelLink', { threadId: thread.id })))
    const seen = await world.browser(linkUrl)('seeQuestion', {})
    await world.settle()
    expect(await plays(world, seen.ok ? seen.data.originalUrl : null)).toBe(false)
  })
})
