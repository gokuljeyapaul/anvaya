import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AudioId } from '@anvaya/shared'
import type { Circle } from '@anvaya/shared'
import { newPerson, relativeIn, removeMember, updateProfile } from '../support/circles'
import type { Someone } from '../support/circles'
import { hoursPass } from '../support/events'
import { madeUpRecording } from '../support/local'
import { jpeg } from '../support/made/jpeg'
import { png } from '../support/made/png'
import { VOICES } from '../support/made/voices'
import { webm } from '../support/made/webm'
import { deleteMedia, opens, seeMedia, sends, uploads } from '../support/media'
import { appaIn, arjunStartsACircle, ask, must } from '../support/people'
import {
  createPost,
  deletePost,
  seePost,
  sees,
  seeTimeline,
  sharePost,
  unsharePost,
  writes,
} from '../support/timelines'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const HIDDEN = { ok: false, error: 'not_found' }
const INVALID = { ok: false, error: 'invalid_request' }
const JPEG = { contentType: 'image/jpeg' }
const ME = { name: 'Arjun', language: 'en-IN', city: null, timeZone: null }

describe('media in a post', () => {
  let world: World
  let arjun: Someone['call']
  let family: Circle
  let meera: Someone

  beforeEach(async () => {
    world = await createWorld()
    ;({ arjun, circle: family } = await arjunStartsACircle(world))
    meera = await relativeIn(world, family, 'Meera')
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })
  const picture = () => sends(world, arjun, jpeg(), JPEG)
  const files = () => [...world.files.stored]

  it('comes in the order it was chosen, of any kind, and needs no words', async () => {
    const film = await sends(world, arjun, webm(), { kind: 'video', contentType: 'video/webm' })
    const letter = await sends(world, arjun, jpeg(), { ...JPEG, kind: 'page' })
    const voice = await sends(world, arjun, VOICES['audio/ogg']?.() ?? jpeg(), {
      kind: 'voice',
      contentType: 'audio/ogg',
    })
    const mediaIds = [voice, await picture(), film, letter]
    const { id } = must(await createPost(arjun, { mediaIds, circleIds: [family.id] }))

    const [entry] = must(await seeTimeline(meera.call)).items
    for (const post of [must(await seePost(meera.call, id)), entry?.post]) {
      expect(post?.text).toBeNull()
      expect(post?.media.map((one) => one.id)).toEqual(mediaIds)
      expect(post?.media[0]).toMatchObject({ kind: 'voice', contentType: 'audio/ogg', status: 'ready' })
    }
  })

  it('must be ready and their own, at most ten, or nothing is made', async () => {
    const good = await picture()
    const wrong = {
      'not finished': await uploads(world, arjun, jpeg(), JPEG),
      refused: await sends(world, arjun, png(), JPEG),
      "Meera's": await sends(world, meera.call, jpeg(), JPEG),
    }
    for (const [what, mediaId] of Object.entries(wrong)) {
      const post = { text: 'Look', mediaIds: [good, mediaId], circleIds: [family.id] }
      expect(await createPost(arjun, post), what).toEqual(INVALID)
    }
    const eleven = [good]
    while (eleven.length < 11) eleven.push(await picture())
    expect(await createPost(arjun, { mediaIds: eleven })).toEqual(INVALID)
    expect(await sees(arjun)).toEqual([])

    // The good one was not used up by any of these.
    const { media } = must(await createPost(arjun, { mediaIds: eleven.slice(0, 10) }))
    expect(media).toHaveLength(10)
  })

  it('can be opened by whoever can see the post, and by nobody the moment they no longer can', async () => {
    const mediaId = await picture()
    const postId = await writes(arjun, 'Look', [], { mediaIds: [mediaId] })
    const suresh = await newPerson(world, 'Suresh')
    expect(await seeMedia(meera.call, mediaId)).toEqual(HIDDEN)

    must(await sharePost(arjun, postId, family))
    expect(await opens(world, meera.call, mediaId)).not.toBeNull()
    expect(await seeMedia(suresh.call, mediaId)).toEqual(HIDDEN)
    must(await unsharePost(arjun, postId, family))
    expect(await seeMedia(meera.call, mediaId)).toEqual(HIDDEN)

    must(await sharePost(arjun, postId, family))
    must(await removeMember(arjun, family, meera.id))
    expect(await seeMedia(meera.call, mediaId)).toEqual(HIDDEN)
    expect(await opens(world, arjun, mediaId)).not.toBeNull()
  })

  it('goes when the post goes, and not before', async () => {
    const mediaIds = [await picture(), await picture()]
    const postId = await writes(arjun, 'Look', [family], { mediaIds })
    expect(await deleteMedia(arjun, mediaIds[0] ?? '')).toEqual({ ok: false, error: 'media_in_use' })
    expect(await deleteMedia(meera.call, mediaIds[0] ?? '')).toEqual(HIDDEN)
    await hoursPass(world.db, 24 * 400, ['media'])
    await world.cleanUp()
    for (const mediaId of mediaIds) expect(await opens(world, meera.call, mediaId)).not.toBeNull()

    must(await deletePost(arjun, postId))
    await world.settle()
    expect(files()).toEqual([])
    for (const mediaId of mediaIds) expect(await seeMedia(arjun, mediaId)).toEqual(HIDDEN)
  })

  it('stays private with a post that is private, however long it waits', async () => {
    const mediaId = await picture()
    await writes(arjun, 'Only for me', [], { mediaIds: [mediaId] })
    await hoursPass(world.db, 48, ['media'])
    await world.cleanUp()
    expect(await opens(world, arjun, mediaId)).not.toBeNull()
    expect(await seeMedia(meera.call, mediaId)).toEqual(HIDDEN)
  })

  describe('belongs to one place', () => {
    const stillThere = async (mediaId: string) => {
      await world.settle()
      expect(await opens(world, meera.call, mediaId)).not.toBeNull()
    }

    it('and not to a second post', async () => {
      const mediaIds = [await picture()]
      await writes(arjun, 'Look', [family], { mediaIds })
      expect(await createPost(arjun, { text: 'Look again', mediaIds })).toEqual(INVALID)
      expect(await sees(arjun)).toEqual(['Look'])
      await stillThere(mediaIds[0] ?? '')

      const another = await picture()
      expect(await createPost(arjun, { mediaIds: [another, another] })).toEqual(INVALID)
    })

    it('and not to a question and a post', async () => {
      const voice = { kind: 'voice', contentType: 'audio/webm' }
      const [posted, asked] = [
        await sends(world, arjun, madeUpRecording(), voice),
        await sends(world, arjun, madeUpRecording(), voice),
      ]
      await writes(arjun, 'Listen', [family], { mediaIds: [posted] })
      const asks = (audioId: string) =>
        ask(arjun, {
          circleId: family.id,
          tellerId: appaIn(family),
          question: { kind: 'audio', audioId: AudioId.parse(audioId) },
          withoutJoining: true,
        })
      expect(await asks(posted)).toEqual(INVALID)
      must(await asks(asked))
      expect(await createPost(arjun, { mediaIds: [asked] })).toEqual(INVALID)
      await stillThere(posted)
    })

    it('and not to a profile after a post, or a post after a profile', async () => {
      const [posted, me] = [await picture(), await picture()]
      await writes(arjun, 'Me', [family], { mediaIds: [posted] })
      must(await updateProfile(arjun, { ...ME, pictureId: me }))
      expect(await updateProfile(arjun, { ...ME, pictureId: posted })).toEqual(INVALID)
      expect(await createPost(arjun, { text: 'Me again', mediaIds: [me] })).toEqual(INVALID)
      await stillThere(posted)
      await stillThere(me)
    })
  })
})
