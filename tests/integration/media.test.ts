import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { newPerson } from '../support/circles'
import { text } from '../support/made/bytes'
import { jpeg } from '../support/made/jpeg'
import { mp4 } from '../support/made/mp4'
import { VOICES } from '../support/made/voices'
import { webm } from '../support/made/webm'
import { deleteMedia, finishMedia, opens, seeMedia, sends, startMedia, uploads } from '../support/media'
import { must } from '../support/people'
import { createWorld } from '../support/world'
import type { World } from '../support/world'

const HIDDEN = { ok: false, error: 'not_found' }
const refusedAs = (error: string) => ({ ok: false, error })
const JPEG = { contentType: 'image/jpeg' }
const MB = 1024 * 1024

describe('sending a file', () => {
  let world: World
  let arjun: Call

  beforeEach(async () => {
    world = await createWorld()
    arjun = (await newPerson(world, 'Arjun')).call
  })
  afterEach(() => {
    expect(world.problems).toEqual([])
  })

  const files = () => [...world.files.stored]
  const statusOf = async (mediaId: string) => must(await seeMedia(arjun, mediaId)).status

  it.each([
    ['picture', ['image/jpeg', 'image/png', 'image/webp']],
    ['page', ['image/jpeg', 'image/png', 'image/webp']],
    ['video', ['video/mp4', 'video/webm', 'video/quicktime']],
    ['voice', Object.keys(VOICES)],
  ])('takes a %s only in the types we know', async (kind, allowed) => {
    const types = [
      'image/jpeg',
      'image/webp',
      'video/quicktime',
      'audio/ogg',
      'image/heic',
      'application/pdf',
      'text/html',
      '',
    ]
    for (const contentType of new Set([...allowed, ...types])) {
      const { ok, ...rest } = await startMedia(arjun, { kind, contentType, bytes: 1000 })
      expect(ok, `${kind} ${contentType}`).toBe(allowed.includes(contentType))
      if (!ok) expect(rest).toEqual({ error: 'file_type_refused' })
    }
  })

  it.each([
    ['picture', 'image/jpeg', 10],
    ['page', 'image/jpeg', 10],
    ['voice', 'audio/webm', 50],
    ['video', 'video/mp4', 50],
  ])('takes a %s (%s) of up to %d MB', async (kind, contentType, most) => {
    must(await startMedia(arjun, { kind, contentType, bytes: most * 1_000_000 }))
    expect(await startMedia(arjun, { kind, contentType, bytes: most * MB + 1 })).toEqual(refusedAs('file_too_big'))
  })

  it('has a limit of its own for each kind', async () => {
    world = await createWorld({ mediaPictureMaxMb: 1, mediaVoiceMaxMb: 2, mediaVideoMaxMb: 3 })
    arjun = (await newPerson(world, 'Arjun')).call
    const largest = async (kind: string, contentType: string) => {
      const sizes = [1, 2, 3, 4]
      const answers = await Promise.all(
        sizes.map((mb) => startMedia(arjun, { kind, contentType, bytes: mb * 1_000_000 })),
      )
      return answers.filter(({ ok }) => ok).length
    }
    expect(await largest('picture', 'image/png')).toBe(1)
    expect(await largest('page', 'image/png')).toBe(1)
    expect(await largest('voice', 'audio/mp4')).toBe(2)
    expect(await largest('video', 'video/webm')).toBe(3)
  })

  it.each([0, -1, 1.5, '1000', null])('refuses a size of %j', async (bytes) => {
    expect(await startMedia(arjun, { kind: 'picture', ...JPEG, bytes })).toEqual(refusedAs('invalid_request'))
  })

  it('waits until the phone says it has arrived, and until we have looked at it', async () => {
    const file = jpeg()
    const { mediaId, uploadUrl, expiresAt } = must(
      await startMedia(arjun, { kind: 'picture', ...JPEG, bytes: file.length }),
    )
    expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now())
    // It never arrived, so there is nothing to finish. The phone may still try again.
    expect(await finishMedia(arjun, mediaId)).toEqual(refusedAs('invalid_request'))
    expect(must(await seeMedia(arjun, mediaId))).toMatchObject({ status: 'waiting', url: null, expiresAt: null })

    world.upload(uploadUrl, file)
    await world.tick()
    expect(await statusOf(mediaId)).toBe('waiting')

    must(await finishMedia(arjun, mediaId))
    await world.settle()
    expect(await statusOf(mediaId)).toBe('ready')
  })

  it('can be told twice that it arrived, even at the same moment', async () => {
    const mediaId = await uploads(world, arjun, jpeg(), JPEG)
    for (const answer of await Promise.all([finishMedia(arjun, mediaId), finishMedia(arjun, mediaId)])) {
      expect(must(answer)).toMatchObject({ id: mediaId, kind: 'picture' })
    }
    await world.settle()
    expect(must(await finishMedia(arjun, mediaId)).status).toBe('ready')
    await world.settle()
    expect(world.files.written).toHaveLength(1)
    expect(await opens(world, arjun, mediaId)).not.toBeNull()
  })

  it.each([
    ['a page from the internet', text('<!doctype html><script>alert(1)</script>'), JPEG],
    ['a drawing with a program in it', text('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), JPEG],
    ['a program', text('MZ\x90\0 and then some'), JPEG],
    ['a film called a picture', mp4(), JPEG],
    ['a picture called a film', jpeg(), { kind: 'video', contentType: 'video/mp4' }],
    ['WebM called MP4', webm(), { kind: 'video', contentType: 'video/mp4' }],
    ['a sound called a picture', VOICES['audio/wav']?.() ?? jpeg(), { contentType: 'image/webp' }],
    ['a picture called a voice', jpeg(), { kind: 'voice', contentType: 'audio/mpeg' }],
    ['a web page called a voice', text('<html>hello</html>'), { kind: 'voice', contentType: 'audio/webm' }],
    ['only the first bytes of a picture', jpeg().slice(0, 3), JPEG],
  ])('refuses %s, and keeps nothing of it', async (_what, file, sending) => {
    const mediaId = await sends(world, arjun, file, sending)
    expect(must(await seeMedia(arjun, mediaId))).toMatchObject({ status: 'refused', url: null, expiresAt: null })
    expect(files()).toEqual([])
    // Finishing it again can't bring it back.
    expect(must(await finishMedia(arjun, mediaId)).status).toBe('refused')
  })

  it.each(Object.entries(VOICES))(
    'keeps a voice exactly as it was said, unless it can hide something: %s',
    async (contentType, make) => {
      const mediaId = await sends(world, arjun, make(), { kind: 'voice', contentType })
      const opened = await opens(world, arjun, mediaId)
      expect(opened?.contentType).toBe(contentType)
      if (contentType !== 'audio/mp4') expect(Buffer.from(opened?.bytes ?? []).equals(make())).toBe(true)
    },
  )

  it('belongs to one person: nobody else can finish it, see it or delete it', async () => {
    const mediaId = await uploads(world, arjun, jpeg(), JPEG)
    const stranger = (await newPerson(world, 'Suresh')).call
    const everyone = [stranger, world.browser()]
    for (const call of everyone) {
      const expected = call === stranger ? HIDDEN : refusedAs('sign_in_required')
      for (const act of [finishMedia, seeMedia, deleteMedia]) expect(await act(call, mediaId)).toEqual(expected)
    }
    expect(await finishMedia(arjun, crypto.randomUUID())).toEqual(HIDDEN)
    must(await finishMedia(arjun, mediaId))
  })
})
