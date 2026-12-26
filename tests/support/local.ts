import { afterAll, vi } from 'vitest'
import type { Call } from '../../web/src/api/client'
import { must } from './people'
import { join } from './made/bytes'
import { element } from './made/webm'
import { openBrowser } from './browser'
import { built } from './providers'
import type { Settings } from './providers'
import { temporaryFolders } from './temporary'
import { WEBM } from './made/voices'

interface Running {
  url: string
  close: () => Promise<void>
}

const LOCAL_ORIGIN = 'http://localhost:5173'
/** Kept from before any test changes what `fetch` does. */
const realFetch = globalThis.fetch

export interface Local {
  /** Changes after a restart. */
  url: () => string
  /** Keeps its cookies through a restart, as a phone would. */
  browser: (linkUrl?: string, origin?: string) => Call
  cookiesOf: (call: Call) => string
  close: () => Promise<void>
  /** Closes, then starts again with the same folder and settings, but for `other` ones. */
  restart: (other?: Settings) => Promise<void>
}

/** Starts the whole backend on a free port, over real HTTP. Everything is closed and removed after the tests. */
export function startsLocally(): (settings?: Settings) => Promise<Local> {
  const newFolder = temporaryFolders()
  const running = new Set<Running>()
  afterAll(() => Promise.all([...running].map((one) => one.close())))

  return async (settings = {}) => {
    const all = { PORT: '0', DATABASE: 'folder', FILES: 'folder', DATA_FOLDER: await newFolder(), ...settings }
    const start = async (other: Settings = {}) => {
      const startLocal = (await built('local.ts', 'startLocal')) as (settings: Settings) => Promise<Running>
      const one = await startLocal({ ...all, ...other })
      running.add(one)
      return one
    }
    let current = await start()
    const close = async () => {
      if (running.delete(current)) await current.close()
    }
    return {
      url: () => current.url,
      browser: browsersFor(() => current.url, settings.WEB_ORIGIN),
      cookiesOf: (call) => cookies.get(call)?.() ?? '',
      close,
      restart: async (other) => {
        await close()
        current = await start(other)
      },
    }
  }
}

const cookies = new WeakMap<Call, () => string>()
/** Browsers for a server that is already running somewhere on this machine. */
export function browsersFor(url: () => string, webOrigin = LOCAL_ORIGIN): Local['browser'] {
  return (linkUrl, origin = webOrigin) => {
    const send = (request: Request) => {
      const { pathname, search } = new URL(request.url)
      return realFetch(new Request(url() + pathname + search, request))
    }
    const opened = openBrowser({ send, origin, linkUrl })
    cookies.set(opened.call, opened.cookies)
    return opened.call
  }
}

/** Everything printed, for reading rehearsal emails. Also keeps them out of the test report. */
export function watchTerminal(): () => string {
  const printed: string[] = []
  const note = (...parts: unknown[]) => {
    printed.push(parts.map((part) => (typeof part === 'string' ? part : JSON.stringify(part))).join(' '))
  }
  for (const method of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(note)
  vi.spyOn(process.stdout, 'write').mockImplementation((text) => {
    note(typeof text === 'string' ? text : new TextDecoder().decode(text))
    return true
  })
  return () => printed.join('\n')
}

/** Everything a voice needs before its sound, and nothing that would have to be hidden. */
const BEFORE_THE_SOUND = join(
  element(0x1a45dfa3, element(0x4282, 'webm'), element(0x4287, [4]), element(0x4285, [2])),
  ...[
    [0x18, 0x53, 0x80, 0x67],
    [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff],
  ],
  element(
    0x1654ae6b,
    element(0xae, element(0xd7, [1]), element(0x73c5, [1]), element(0x83, [2]), element(0x86, 'A_OPUS')),
  ),
)

/** A made-up recording, which stays as it is when cleaned. Bigger than any JSON the API accepts, as real ones are. */
export function madeUpRecording(bytes = 200_000): Uint8Array<ArrayBuffer> {
  const sound = Uint8Array.from({ length: bytes }, (_, i) => (i * 7 + (i >> 8)) % 256)
  const cluster = (length: number) =>
    element(0x1f43b675, element(0xe7, [0]), element(0xa3, [0x81, 0, 0, 0x80], sound.subarray(0, length)))
  const around = BEFORE_THE_SOUND.length + cluster(0).length
  return join(BEFORE_THE_SOUND, cluster(Math.max(bytes - around, 0))).slice(0, bytes)
}

/** What a phone does with an upload link. */
export async function put(url: string, recording: Uint8Array<ArrayBuffer>, contentType = 'audio/webm') {
  return realFetch(url, {
    method: 'PUT',
    headers: { 'content-type': contentType, 'if-none-match': '*' },
    body: recording,
  })
}

/** What a phone's player does with a play link. */
export async function listen(url: string, range?: string) {
  const response = await realFetch(url, { headers: range === undefined ? {} : { range } })
  return { status: response.status, headers: response.headers, bytes: new Uint8Array(await response.arrayBuffer()) }
}

/** Appa records and sends through his private link, bytes and all. */
export async function appaSends(
  local: Pick<Local, 'browser'>,
  linkUrl: string,
  recording: Uint8Array<ArrayBuffer>,
  aiAllowed = false,
): Promise<void> {
  const appa = local.browser(linkUrl)
  const { audioId, uploadUrl } = must(await appa('startAnswerUpload', { ...WEBM, bytes: recording.length }))
  const response = await put(uploadUrl, recording)
  if (!response.ok) throw new Error(`The upload was refused: ${String(response.status)}`)
  must(await appa('answer', { audioId, aiAllowed }))
}
