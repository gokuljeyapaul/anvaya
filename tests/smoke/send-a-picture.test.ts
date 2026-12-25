import { expect, it, vi } from 'vitest'
import { newPerson, updateProfile } from '../support/circles'
import { listen, put, startsLocally, watchTerminal } from '../support/local'
import { hiddenIn } from '../support/made/hidden'
import { jpeg, readJpeg } from '../support/made/jpeg'
import { finishMedia, seeMedia, startMedia } from '../support/media'
import { must } from '../support/people'

const start = startsLocally()

it('a phone can send a picture, and gets it back without its hidden details, even after a restart', async () => {
  watchTerminal()
  const local = await start()
  const { call } = await newPerson(local, 'Arjun')
  const file = jpeg()
  const picture = { kind: 'picture', contentType: 'image/jpeg', bytes: file.length }
  const { mediaId, uploadUrl } = must(await startMedia(call, picture))
  expect((await put(uploadUrl, file, 'image/jpeg')).ok).toBe(true)
  must(await finishMedia(call, mediaId))
  const ready = async () => {
    const seen = must(await seeMedia(call, mediaId))
    expect(seen.status).toBe('ready')
    return seen.url ?? ''
  }
  await vi.waitFor(ready, { timeout: 10_000 })
  must(await updateProfile(call, { name: 'Arjun', language: 'en-IN', city: null, timeZone: null, pictureId: mediaId }))

  await local.restart()
  const { status, headers, bytes } = await listen(await ready())
  expect(status).toBe(200)
  expect(headers.get('content-type')).toBe('image/jpeg')
  expect(headers.get('x-content-type-options')).toBe('nosniff')
  expect(hiddenIn(bytes)).toEqual([])
  expect(Buffer.from(readJpeg(bytes).pixels).equals(readJpeg(file).pixels)).toBe(true)
}, 30_000)
