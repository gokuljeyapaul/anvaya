import { request } from 'node:http'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { appaIn, arjunStartsACircle, must, ask } from '../support/people'
import { listen, madeUpRecording, put, startsLocally, watchTerminal } from '../support/local'
import type { Local } from '../support/local'

const SLOW = 30_000

const start = startsLocally()

interface House {
  local: Local
  arjun: Call
  /** Arjun asks aloud, and the recording gets a play link. */
  askAloud: (audioId: string) => ReturnType<Call>
  linkTo: (audioId: string) => Promise<{ url: string; expiresAt: string }>
}
let shared: Promise<House> | undefined

/** One server for the whole file, because starting one is slow. */
const house = () => (shared ??= open())

async function open(): Promise<House> {
  watchTerminal()
  // Every recording here gets a private link from the same person.
  const local = await start({ LINKS_DAILY_MAX: '100' })
  const { arjun, circle } = await arjunStartsACircle({ browser: () => local.browser() })
  const askAloud = (audioId: string) =>
    ask(arjun, {
      circleId: circle.id,
      tellerId: appaIn(circle),
      question: { kind: 'audio', audioId },
      withoutJoining: true,
    })
  return {
    local,
    arjun,
    askAloud,
    linkTo: async (audioId) => {
      const { thread } = must(await askAloud(audioId)) as { thread: { id: string } }
      const [question] = must(await arjun('seeThread', { threadId: thread.id })).turns
      // It is cleaned first.
      return vi.waitFor(async () => must(await arjun('play', { turnId: question?.id ?? '' })), { timeout: 5000 })
    },
  }
}

const newUpload = async ({ arjun }: House, bytes = 2000) =>
  must(await arjun('startUpload', { contentType: 'audio/webm', bytes }))

/** A recording that has arrived, with the link that brought it and the link that plays it. */
async function kept(recording = madeUpRecording(2000)) {
  const all = await house()
  const upload = await newUpload(all, recording.length)
  expect((await put(upload.uploadUrl, recording)).ok).toBe(true)
  return { ...all, upload, play: await all.linkTo(upload.audioId), recording }
}

/** Every mixture of two links: one part of the first is swapped for the same part of the second. */
function mixtures(one: string, other: string): string[] {
  const parts = (url: string) => url.split(/([/?&=.:])/)
  const [left, right] = [parts(one), parts(other)]
  return left
    .map((_part, i) => left.map((part, j) => (i === j ? (right[i] ?? '') : part)).join(''))
    .filter((mixed) => mixed !== one && mixed !== other)
}

/** The link with one character of its longest secret-looking part changed. */
function guessed(url: string): string {
  const [longest = ''] = (url.match(/[\w-]{16,}/g) ?? []).toSorted((a, b) => b.length - a.length)
  const middle = Math.floor(longest.length / 2)
  const wrong = longest[middle] === 'a' ? 'b' : 'a'
  return url.replace(longest, longest.slice(0, middle) + wrong + longest.slice(middle + 1))
}

/** Sends an address exactly as written. `fetch` would tidy "../" away first. */
function sendRaw(base: string, path: string, method: string): Promise<{ status: number; body: string }> {
  const { hostname, port } = new URL(base)
  return new Promise((resolve, reject) => {
    const sending = request({ hostname, port, path, method }, (response) => {
      let body = ''
      response.on('data', (chunk: Buffer) => (body += chunk.toString()))
      response.on('end', () => {
        resolve({ status: response.statusCode ?? 0, body })
      })
    })
    sending.on('error', reject)
    sending.end(method === 'PUT' ? 'replaced' : undefined)
  })
}

describe('links to files on the build machine', () => {
  // Not left to the first test, which would need longer than the rest.
  beforeAll(async () => {
    await house()
  }, SLOW)

  afterEach(() => vi.useRealTimers())

  it('carry a recording there and back, whole', async () => {
    const { local, play, recording } = await kept(madeUpRecording())
    const heard = await listen(play.url)

    expect(new URL(play.url).origin).toBe(new URL(local.url()).origin)
    expect(heard.status).toBe(200)
    expect(heard.headers.get('content-type')).toContain('audio/webm')
    expect(Buffer.from(heard.bytes).equals(recording)).toBe(true)
  })

  it.each([
    ['bytes=0-1', 0, 2],
    ['bytes=500-999', 500, 1000],
    ['bytes=1990-', 1990, 2000],
    ['bytes=-3', 1997, 2000],
    ['bytes=1990-9999', 1990, 2000],
  ])('play part of a recording, as a phone asks: %s', async (range, from, to) => {
    const { play, recording } = await kept()
    const part = await listen(play.url, range)

    expect(part.status).toBe(206)
    expect(part.headers.get('content-range')).toBe(`bytes ${String(from)}-${String(to - 1)}/2000`)
    expect(part.headers.get('content-length')).toBe(String(to - from))
    expect([...part.bytes]).toEqual([...recording.slice(from, to)])
  })

  it('say so when a phone asks for more than there is', async () => {
    const { play } = await kept()
    expect((await listen(play.url)).headers.get('accept-ranges')).toBe('bytes')
    const past = await listen(play.url, 'bytes=2000-')
    expect(past.status).toBe(416)
    expect(past.headers.get('content-range')).toBe('bytes */2000')
  })

  it('do one thing only: an upload link never plays, and a play link never uploads', async () => {
    const { upload, play, recording } = await kept()

    expect((await listen(upload.uploadUrl)).status).toBeGreaterThanOrEqual(400)
    expect((await put(play.url, madeUpRecording(10))).status).toBeGreaterThanOrEqual(400)
    expect([...(await listen(play.url)).bytes]).toEqual([...recording])
  })

  it('work for one file only, and cannot be guessed or pieced together', async () => {
    const one = await kept()
    const other = await kept()

    for (const url of [guessed(one.play.url), ...mixtures(one.play.url, other.play.url)]) {
      expect((await listen(url)).status, url).toBeGreaterThanOrEqual(400)
    }
    const [first, second] = [await newUpload(one), await newUpload(one)]
    for (const url of [guessed(first.uploadUrl), ...mixtures(first.uploadUrl, second.uploadUrl)]) {
      expect((await put(url, one.recording)).status, url).toBeGreaterThanOrEqual(400)
    }
    for (const { audioId } of [first, second]) expect((await one.askAloud(audioId)).ok).toBe(false)
  })

  it('stop working when they said they would', async () => {
    const all = await kept()
    const unused = await newUpload(all)
    const last = Math.max(Date.parse(all.play.expiresAt), Date.parse(unused.expiresAt))
    vi.useFakeTimers({ toFake: ['Date'], now: last + 1000 })

    expect((await listen(all.play.url)).status).toBeGreaterThanOrEqual(400)
    expect((await put(unused.uploadUrl, all.recording)).status).toBeGreaterThanOrEqual(400)
  })

  it('never reach another file on the machine', async () => {
    const { local, play, upload } = await kept()
    const escapes = ['../../../../package.json', '..%2f..%2f..%2f..%2fpackage.json', '%2e%2e/%2e%2e/package.json']
    for (const [url, method] of [
      [play.url, 'GET'],
      [upload.uploadUrl, 'PUT'],
    ] as const) {
      const { pathname, search } = new URL(url)
      const folders = pathname.split('/')
      for (const escape of [...escapes, '/etc/passwd', '%2fetc%2fpasswd']) {
        for (let keep = 1; keep <= folders.length; keep += 1) {
          const path = [...folders.slice(0, keep), escape].join('/') + search
          const { status, body } = await sendRaw(local.url(), path, method)
          expect(status, `${method} ${path}`).toBeGreaterThanOrEqual(400)
          expect(body).not.toMatch(/"workspaces"|root:/)
        }
      }
    }
  })

  // The original is never changed, not even by someone who still has the link that sent it.
  it('cannot replace a recording that has arrived', async () => {
    const { upload, play, recording } = await kept()
    await put(upload.uploadUrl, madeUpRecording(10))
    expect([...(await listen(play.url)).bytes]).toEqual([...recording])
  })

  it('keep the first recording whole when several arrive at the same moment', async () => {
    const all = await house()
    for (let times = 0; times < 10; times += 1) {
      const { audioId, uploadUrl } = await newUpload(all, 200)
      const sent = Array.from({ length: 8 }, (_, i) => madeUpRecording(200).with(-1, i))
      const answers = await Promise.all(sent.map((recording) => put(uploadUrl, recording)))
      const kept = sent.filter((_recording, i) => answers[i]?.ok)
      expect(kept).toHaveLength(1)
      const { bytes } = await listen((await all.linkTo(audioId)).url)
      expect(kept[0] && Buffer.from(bytes).equals(kept[0])).toBe(true)
    }
  })

  it('leave no copy of a recording in between, nor on a shared phone', async () => {
    const { play } = await kept()
    const cache = (await listen(play.url)).headers.get('cache-control') ?? ''
    expect(cache).toContain('no-store')
    expect(cache).not.toContain('public')
  })

  it('never count half a recording as a recording, and let the phone try again', async () => {
    const all = await house()
    const { audioId, uploadUrl } = await newUpload(all)
    await breakOff(uploadUrl)
    expect((await all.askAloud(audioId)).ok).toBe(false)

    const recording = madeUpRecording(2000)
    expect((await put(uploadUrl, recording)).ok).toBe(true)
    expect([...(await listen((await all.linkTo(audioId)).url)).bytes]).toEqual([...recording])
  })
})

/** Starts an upload of 2000 bytes, and loses the connection after 1000. */
function breakOff(url: string): Promise<void> {
  return new Promise((resolve) => {
    const headers = { 'content-type': 'audio/webm', 'content-length': '2000' }
    const sending = request(url, { method: 'PUT', headers })
    sending.on('error', () => {
      // Hanging up is an error here, and exactly what this is for.
    })
    sending.write(madeUpRecording(1000), () => {
      setTimeout(() => {
        sending.destroy()
        setTimeout(resolve, 50)
      }, 50)
    })
  })
}
