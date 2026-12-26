import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPerson } from '../support/circles'
import { jpeg } from '../support/made/jpeg'
import { mp4 } from '../support/made/mp4'
import { SOUND_TYPES, SPOKEN } from '../support/made/sound'
import { wav } from '../support/made/wav'
import { webm } from '../support/made/webm'
import { deleteMedia, finishMedia, seeMedia, startMedia } from '../support/media'
import { must } from '../support/people'
import { createStandInR2, filesInR2 } from '../support/r2'
import { createWorld } from '../support/world'

const MINUTE_MS = 60_000

describe('a link to a file', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('plays for five minutes, so somebody who has lost access keeps it no longer', async () => {
    const r2 = createStandInR2()
    const files = await filesInR2(r2)
    r2.kept.set('raman/tooth', { bytes: new Uint8Array(3), contentType: 'audio/webm', at: 0 })
    const { url, expiresAt } = await files.playLink('raman/tooth')
    const left = Date.parse(expiresAt) - Date.now()
    expect(left).toBeGreaterThan(4 * MINUTE_MS)
    expect(left).toBeLessThanOrEqual(5 * MINUTE_MS)
    expect((await r2.phone('GET', url)).status).toBe(200)
    // Or what an admin saw, and a family's pictures, would stay on the phone when the page is long gone.
    expect((await r2.phone('GET', url)).headers.get('cache-control')).toBe('private, no-store')
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(expiresAt) + 2000 })
    expect((await r2.phone('GET', url)).status).toBe(403)
  })
})

const KINDS = [
  ...SOUND_TYPES.map((contentType) => ({ kind: 'voice', contentType, make: () => SPOKEN[contentType]({}) })),
  { kind: 'voice_sample', contentType: 'audio/wav', make: () => wav(10) },
  { kind: 'picture', contentType: 'image/jpeg', make: () => jpeg() },
  { kind: 'page', contentType: 'image/jpeg', make: () => jpeg() },
  { kind: 'video', contentType: 'video/mp4', make: () => mp4() },
  { kind: 'video', contentType: 'video/webm', make: () => webm() },
]

describe.each(KINDS)('$kind, $contentType', ({ kind, contentType, make }) => {
  let world: Awaited<ReturnType<typeof createWorld>>
  beforeEach(async () => {
    world = await createWorld()
  })

  it('what we have looked at is never where the phone can still send something', async () => {
    const { call } = await newPerson(world, 'Diya')
    const { mediaId, uploadUrl } = must(await startMedia(call, { kind, contentType, bytes: make().length }))
    world.upload(uploadUrl, make())
    must(await finishMedia(call, mediaId))
    await world.settle()
    const { url } = must(await seeMedia(call, mediaId))
    expect(await world.files.open(url ?? '')).not.toBeNull()

    // Sent again while the link still lasts, which storage allows once the first is gone.
    world.upload(uploadUrl, make())
    must(await deleteMedia(call, mediaId))
    await world.settle()
    world.upload(uploadUrl, make())
    expect(await world.files.open(url ?? ''), 'what the old link plays').toBeNull()
  })
})
