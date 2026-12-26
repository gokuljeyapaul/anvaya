import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFilesUp } from '../../web/src/flows/files-up'
import { newId } from '../../web/src/flows/new-id'
import { no, scripted, yes } from '../support/flows'

const PICTURE = { kind: 'picture' as const, file: new Blob(['a picture']), contentType: 'image/jpeg' }

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('sending files', () => {
  function sending(seeMedia: unknown) {
    const startMedia = yes({ mediaId: 'mango', uploadUrl: 'https://files.test' })
    const backend = scripted({ startMedia, finishMedia: yes({ status: 'waiting' }), seeMedia })
    const files = createFilesUp(backend.call, () => Promise.resolve(true))
    return { backend, send: () => files.send([PICTURE], 'a post') }
  }

  it('waits until hidden details were taken out, because nothing can be made with it before', async () => {
    const { backend, send } = sending(yes({ status: 'waiting' }))
    const sent = send()
    const done = vi.fn()
    void sent.then(done)
    await vi.advanceTimersByTimeAsync(5000)
    expect(done).not.toHaveBeenCalled()
    backend.answers.seeMedia = yes({ status: 'ready' })
    await vi.advanceTimersByTimeAsync(1000)
    expect(await sent).toEqual(yes(['mango']))
    // The next time nobody has to look.
    backend.answers.seeMedia = no('offline')
    expect(await send()).toEqual(yes(['mango']))
    expect(backend.times('startMedia')).toBe(1)
  })

  it('goes on with the same file when the connection was gone, or it took too long', async () => {
    const { backend, send } = sending(no('offline'))
    expect(await send()).toEqual(no('offline'))
    backend.answers.seeMedia = yes({ status: 'waiting' })
    const slow = send()
    await vi.advanceTimersByTimeAsync(130_000)
    expect(await slow).toEqual(no('still_working'))
    backend.answers.seeMedia = yes({ status: 'ready' })
    expect(await send()).toEqual(yes(['mango']))
    expect(backend.times('startMedia')).toBe(1)
  })

  it('says when it can’t be shown', async () => {
    expect(await sending(yes({ status: 'refused' })).send()).toEqual(no('file_type_refused'))
  })
})

it('an id is a real one, also where the browser can’t make it', () => {
  const shape = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
  expect(newId()).toMatch(shape)
  const real = crypto
  vi.stubGlobal('crypto', { getRandomValues: (into: Uint8Array<ArrayBuffer>) => real.getRandomValues(into) })
  expect(newId()).toMatch(shape)
  expect(newId()).not.toBe(newId())
})
