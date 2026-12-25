import type { Circle, Turn } from '@anvaya/shared'
import type { Call } from '../../web/src/api/client'
import { relativeIn, startAlone, updateProfile } from './circles'
import type { Someone } from './circles'
import { jpeg } from './made/jpeg'
import { seeMedia, sends } from './media'
import { appaJoins, appaTellsAStory, must, storyIn } from './people'
import { seeCircleTimeline, seeTimeline, writes } from './timelines'
import type { World } from './world'
import { atHome } from './home'

export interface Family {
  arjun: Call
  appa: Call
  meera: Someone
  circle: Circle
  cousins: Circle
  threadId: string
  storyId: string
  /** Meera's post, in both circles, and its picture. */
  postId: string
  pictureId: string
  /** Meera's own picture. */
  faceId: string
}

/** A family that has used everything there is: AI, a show, a kept word, replies, posts and pictures. */
export async function aFamily(world: World): Promise<Family> {
  const asked = await appaTellsAStory(world)
  const { arjun, circle } = asked
  await world.settle()
  const { id: storyId } = await storyIn(asked)
  must(await arjun('confirmSpeaker', { turnId: storyId }))
  must(await arjun('directShow', { turnId: storyId, status: 'approved', keepScenes: [0] }))
  const appa = await appaJoins(world, asked)
  must(await appa('reply', { threadId: asked.thread.id, said: { kind: 'text', text: 'And then she laughed.' } }))

  const meera = await relativeIn(world, circle, 'Meera')
  const cousins = must(await startAlone(arjun, 'Cousins'))
  await world.db.query(`insert into circle_member (circle_id, person_id, role) values ($1, $2, 'member')`, [
    cousins.id,
    meera.id,
  ])
  must(await meera.call('keepWord', { turnId: storyId, word: 1 }))
  const faceId = await sends(world, meera.call, jpeg(), { contentType: 'image/jpeg' })
  const profile = { name: 'Meera', language: 'en-IN', city: null, timeZone: null }
  must(await updateProfile(meera.call, { ...profile, pictureId: faceId }))
  const pictureId = await sends(world, meera.call, jpeg({ orientation: 6 }), { contentType: 'image/jpeg' })
  const postId = await writes(meera.call, 'The beach at last', [circle, cousins], { mediaIds: [pictureId] })
  await writes(meera.call, 'Only for me')
  await world.settle()
  return { arjun, appa, meera, circle, cousins, threadId: asked.thread.id, storyId, postId, pictureId, faceId }
}

/** Links are new each time somebody looks. */
const CHANGES = new Set(['url', 'expiresAt', 'readAloudUrl', 'originalUrl', 'next'])

/** Everything each of them can see and open, as one long text. */
export async function whatTheySee(world: World, family: Family): Promise<string> {
  const seen: unknown[] = []
  for (const call of [family.arjun, family.appa, family.meera.call]) {
    seen.push(must(await atHome(call)), must(await seeTimeline(call)))
    seen.push(must(await call('seeCircle', { circleId: family.circle.id })))
    seen.push(must(await seeCircleTimeline(call, family.circle)))
    seen.push(must(await call('seeThread', { threadId: family.threadId })))
    seen.push(must(await call('ourWords', { circleId: family.circle.id })))
    seen.push(must(await call('seeShow', { turnId: family.storyId })))
    seen.push((await world.files.open(must(await call('play', { turnId: family.storyId })).url))?.bytes.length)
    for (const mediaId of [family.pictureId, family.faceId]) {
      const { url } = must(await seeMedia(call, mediaId))
      seen.push((await world.files.open(url ?? ''))?.bytes.length)
    }
  }
  return JSON.stringify(
    seen,
    (key, value: unknown) => {
      if (CHANGES.has(key)) return undefined
      return key === 'understanding' && isEmpty(value as Turn['understanding']) ? null : value
    },
    1,
  )
}

/** A typed reply is only read aloud. Whether that says "nothing to show" or nothing at all makes no difference. */
const isEmpty = (understood: Turn['understanding']) =>
  !understood?.transcript && (understood?.translation ?? []).length === 0
