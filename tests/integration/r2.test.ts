import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asPrinted } from '../support/housekeeping'
import { createStandInR2, filesInR2, R2 } from '../support/r2'
import type { R2Files, StandInR2 } from '../support/r2'

const PATH = 'raman/the-swallowed-tooth'
const JPEG = { 'content-type': 'image/jpeg', 'if-none-match': '*' }
const HOUR_MS = 60 * 60_000
const MB = 1024 * 1024
const down = () => new Response(`<Error><Resource>${PATH}</Resource></Error>`, { status: 503 })
const bytes = (length: number, from = 0) => Uint8Array.from({ length }, (_, i) => (i + from) % 251)
const all = async (stream: ReadableStream) => new Uint8Array(await new Response(stream).arrayBuffer())

describe('private files in R2', () => {
  let r2: StandInR2
  let files: R2Files

  beforeEach(async () => {
    r2 = createStandInR2()
    files = await filesInR2(r2)
  })
  afterEach(() => {
    vi.useRealTimers()
    expect(r2.unfinished()).toBe(0)
  })
  const write = (content: Uint8Array<ArrayBuffer>, path = PATH) =>
    files.write({ path, content: content.buffer, contentType: 'image/jpeg' })

  it('keeps a file as it was, and gives back all of it or a part', async () => {
    await write(bytes(1000))
    expect(r2.kept.get(PATH)).toMatchObject({ bytes: bytes(1000), contentType: 'image/jpeg' })
    expect(await all(await files.read(PATH))).toEqual(bytes(1000))
    expect(await all(await files.read(PATH, { from: 10, to: 20 }))).toEqual(bytes(10, 10))
    expect(await all(await files.read(PATH, { from: 0, to: 1 }))).toEqual(bytes(1))
    expect([await files.exists(PATH), await files.size(PATH)]).toEqual([true, 1000])
    await write(bytes(5))
    expect(await files.size(PATH)).toBe(5)
    expect(r2.refusals).toEqual([])
  })

  it('knows a file that is not there from storage that is down', async () => {
    expect([await files.exists(PATH), await files.size(PATH)]).toEqual([false, null])
    await expect(files.read(PATH)).rejects.toThrow()
    for (const step of ['head', 'get', 'put', 'list', 'remove', 'removeMany'] as const) r2.answers.set(step, down)
    // Taken for gone, a story would be cleared away.
    for (const work of [
      () => files.exists(PATH),
      () => files.size(PATH),
      () => files.read(PATH),
      () => write(bytes(1)),
      () => files.list({ limit: 5 }),
      () => files.remove([PATH]),
    ]) {
      await expect(work()).rejects.toThrow()
    }
  })

  describe('an upload link', () => {
    const link = (size = 100) => files.uploadLink({ path: PATH, contentType: 'image/jpeg', bytes: size })

    it('is for one file, of this type and exactly this size, and only when nothing is there', async () => {
      const { url } = await link()
      const attempts: [Record<string, string>, number][] = [
        [{ ...JPEG, 'content-type': 'text/html' }, 100],
        [{ 'if-none-match': '*' }, 100],
        [JPEG, 101],
        [JPEG, 99],
        // Without this, it could replace a file that is already there.
        [{ 'content-type': 'image/jpeg' }, 100],
      ]
      for (const [headers, size] of attempts) {
        expect((await r2.phone('PUT', url, headers, bytes(size))).status).toBe(403)
      }
      const other = url.replace('the-swallowed-tooth', 'another-story')
      expect((await r2.phone('PUT', other, JPEG, bytes(100))).status).toBe(403)
      for (const method of ['GET', 'HEAD', 'DELETE']) expect((await r2.phone(method, url)).status).toBe(403)
      expect(r2.kept.size).toBe(0)

      expect((await r2.phone('PUT', url, JPEG, bytes(100))).status).toBe(200)
      expect((await r2.phone('PUT', url, JPEG, bytes(100, 7))).status).toBe(412)
      expect(r2.kept.get(PATH)).toMatchObject({ bytes: bytes(100), contentType: 'image/jpeg' })
    })
  })

  it('a play link opens that one file, also from the middle, and needs nothing else', async () => {
    await write(bytes(1000))
    await write(bytes(10), 'raman/another-story')
    const { url } = await files.playLink(PATH)
    const played = await r2.phone('GET', url)
    expect(new Uint8Array(await played.arrayBuffer())).toEqual(bytes(1000))
    const part = await r2.phone('GET', url, { range: 'bytes=900-' })
    expect([part.status, new Uint8Array(await part.arrayBuffer())]).toEqual([206, bytes(100, 900)])
    expect((await r2.phone('GET', url.replace('the-swallowed-tooth', 'another-story'))).status).toBe(403)
    for (const method of ['PUT', 'DELETE']) expect((await r2.phone(method, url)).status).toBe(403)
    expect(r2.kept.size).toBe(2)
  })

  it.each([
    ['upload', HOUR_MS],
    ['play', 5 * 60_000],
  ] as const)('the link to %s ends when it says it does, within %i ms', async (kind, most) => {
    await write(bytes(10), 'raman/another-story')
    const upload = { path: PATH, contentType: 'image/jpeg', bytes: 10 }
    const { url, expiresAt } = await (kind === 'upload'
      ? files.uploadLink(upload)
      : files.playLink('raman/another-story'))
    const use = () => (kind === 'upload' ? r2.phone('PUT', url, JPEG, bytes(10)) : r2.phone('GET', url))
    const left = Date.parse(expiresAt) - Date.now()
    expect(left).toBeGreaterThan(4 * 60_000)
    expect(left).toBeLessThanOrEqual(most)
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(expiresAt) + 2000 })
    expect((await use()).status).toBe(403)
    vi.setSystemTime(Date.parse(expiresAt) - 5000)
    expect((await use()).status).toBe(200)
  })

  it('makes links without asking anybody, and never shows the secret in them', async () => {
    const links = [
      await files.playLink(PATH),
      await files.uploadLink({ path: PATH, contentType: 'image/jpeg', bytes: 1 }),
    ]
    expect(r2.steps).toEqual([])
    for (const { url } of links) {
      expect(url).toMatch(/^https:\/\//)
      expect(url).not.toContain(R2.secretAccessKey)
    }
  })

  it('removes many at once, with few requests, and does not mind one that is already gone', async () => {
    const paths = Array.from({ length: 1500 }, (_, i) => `raman/story-${String(i)}`)
    for (const path of [...paths, 'raman/keep']) r2.kept.set(path, { bytes: bytes(1), contentType: 'a/b', at: 0 })
    await files.remove([...paths, 'raman/never-there'])
    expect([...r2.kept.keys()]).toEqual(['raman/keep'])
    // Cloudflare's free plan allows 50 requests each time our code runs.
    expect(r2.steps.length).toBeLessThanOrEqual(5)
    r2.steps.length = 0
    await files.remove([])
    await files.remove(['raman/keep'])
    expect(r2.kept.size).toBe(0)
    expect(r2.steps).toHaveLength(1)
  })

  it('copies a file as it was without reading it, and notices when that failed', async () => {
    r2.kept.set('raman/tooth', { bytes: new Uint8Array([1, 2, 3]), contentType: 'audio/webm', at: 0 })
    await files.copy('raman/tooth', 'raman/tooth/moved/1')
    expect(r2.kept.get('raman/tooth/moved/1')).toMatchObject({
      bytes: new Uint8Array([1, 2, 3]),
      contentType: 'audio/webm',
    })
    expect(r2.steps).toEqual(['copy'])
    await expect(files.copy('raman/nothing', 'raman/other')).rejects.toThrow()
    r2.answers.set('copy', () => new Response('<Error><Code>InternalError</Code></Error>'))
    await expect(files.copy('raman/tooth', 'raman/other')).rejects.toThrow('R2 could not copy a file')
  })

  it('notices when a few could not be removed, though the answer looks fine', async () => {
    const said = `<DeleteResult><Error><Key>${PATH}</Key><Code>InternalError</Code></Error></DeleteResult>`
    r2.answers.set('removeMany', () => new Response(said)).set('remove', down)
    await expect(files.remove([PATH, 'raman/another-story'])).rejects.toThrow()
  })

  it('never takes an answer that is no list for an empty shelf', async () => {
    await write(bytes(1))
    for (const said of [
      '<!doctype html><html><body>Please sign in</body></html>',
      '',
      '{}',
      '<Error><Code>x</Code></Error>',
    ]) {
      r2.answers.set('list', () => new Response(said, { headers: { 'content-type': 'text/html' } }))
      // Taken for empty, every story would look as if its recording were gone.
      await expect(files.list({ limit: 5 }), said).rejects.toThrow()
    }
  })

  it('never says whose file it was, or how it was signed, when something fails', async () => {
    await write(bytes(1))
    for (const step of ['head', 'get', 'put', 'list', 'remove', 'removeMany', 'start'] as const) {
      r2.answers.set(step, down)
    }
    const offline = await filesInR2({
      send: (input) =>
        Promise.reject(new TypeError(`fetch failed: ${input instanceof Request ? input.url : String(input)}`)),
    })
    for (const storage of [files, offline]) {
      for (const work of [
        () => storage.exists(PATH),
        () => storage.read(PATH),
        () => storage.write({ path: PATH, content: new ArrayBuffer(1), contentType: 'image/jpeg' }),
        () => storage.remove([PATH]),
        () => storage.list({ after: PATH, limit: 1 }),
      ]) {
        const error: unknown = await work().then(
          () => null,
          (reason: unknown) => reason,
        )
        expect(error).toBeInstanceOf(Error)
        const shown = asPrinted(error)
        for (const word of ['raman', 'tooth', 'Signature', R2.accessKeyId, R2.secretAccessKey, 'made-up-account']) {
          expect(shown).not.toContain(word)
        }
      }
    }
  })

  describe('a big file from our own code', { timeout: 60_000 }, () => {
    /** Notes how far ahead of the sending it has been read. */
    function source(size: number, fails = false) {
      let read = 0
      const piece = 64 * 1024
      const content = new ReadableStream<Uint8Array<ArrayBuffer>>(
        {
          pull(controller) {
            if (read >= size) {
              if (fails) controller.error(new Error('The phone went away'))
              else controller.close()
              return
            }
            const next = bytes(Math.min(piece, size - read), read % 251)
            read += next.length
            controller.enqueue(next)
          },
        },
        { highWaterMark: 0 },
      )
      return { content, read: () => read }
    }
    const send = (content: ReadableStream<Uint8Array<ArrayBuffer>>, size: number) =>
      files.writeStream({ path: PATH, content, contentType: 'video/mp4', bytes: size })

    it.each([1, 5 * MB, 12 * MB + 17])('arrives whole when it is %i bytes', async (size) => {
      await send(source(size).content, size)
      const file = r2.kept.get(PATH)
      expect([file?.contentType, file?.bytes.length]).toEqual(['video/mp4', size])
      expect(Buffer.compare(file?.bytes ?? bytes(0), bytes(size))).toBe(0)
      expect(r2.refusals).toEqual([])
    })

    it('is never all in memory', async () => {
      const { content, read } = source(48 * MB)
      let first = Infinity
      const send48 = await filesInR2({
        async send(input, init) {
          const answer = await r2.send(input, init)
          if (r2.steps.includes('part')) first = Math.min(first, read())
          return answer
        },
      })
      await send48.writeStream({ path: PATH, content, contentType: 'video/mp4', bytes: 48 * MB })
      expect(r2.kept.get(PATH)?.bytes.length).toBe(48 * MB)
      // A Worker has 128 MB for everybody it is answering.
      expect(first).toBeLessThanOrEqual(24 * MB)
    })

    it.each([1000, 11 * MB])('leaves nothing behind when it breaks off after %i bytes', async (size) => {
      await expect(send(source(size, true).content, size + 1)).rejects.toThrow()
      await expect(send(source(size, true).content, size)).rejects.toThrow()
      expect(r2.kept.size).toBe(0)
    })

    it.each([1000, 11 * MB])('is refused when it is not the size it said: %i bytes', async (size) => {
      await expect(send(source(size).content, size - 1)).rejects.toThrow()
      await expect(send(source(size).content, size + 1)).rejects.toThrow()
      expect(r2.kept.size).toBe(0)
    })

    it.each(['part', 'finish'] as const)('leaves nothing behind when storage fails at the %s', async (step) => {
      r2.answers.set(step, down)
      await expect(send(source(11 * MB).content, 11 * MB)).rejects.toThrow()
      // S3 may start with a good answer, and only then find out that it failed.
      r2.answers.set('finish', () => new Response('<Error><Code>InternalError</Code></Error>'))
      r2.answers.delete('part')
      await expect(send(source(11 * MB).content, 11 * MB)).rejects.toThrow()
      expect(r2.kept.size).toBe(0)
    })

    it('says what went wrong first, even when it cannot clean up either', async () => {
      r2.answers.set('stop', down)
      const error = await send(source(11 * MB, true).content, 11 * MB).catch((reason: unknown) => reason)
      expect(asPrinted(error)).toContain('The phone went away')
      expect(asPrinted(error)).not.toContain('raman')
      expect(r2.kept.size).toBe(0)
      r2.forgetUnfinished()
    })
  })
})
