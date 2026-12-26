import { LIVE } from '@anvaya/shared'
import { LINE_PATHS, linesIn } from '../integrations/cloudflare/live'
import { createSwitchboard } from '../integrations/live/switchboard'
import type { Noted, Socket, Switchboard } from '../integrations/live/switchboard'

/** The part that we use of Cloudflare's own WebSocket and objects. */
interface CloudflareSocket {
  readyState: number
  send: (text: string) => void
  close: (code?: number) => void
  serializeAttachment: (what: Noted) => void
  deserializeAttachment: () => Noted | null
}
interface Kept {
  acceptWebSocket: (socket: CloudflareSocket) => void
  getWebSockets: () => CloudflareSocket[]
  setWebSocketAutoResponse: (pair: object) => void
  storage: { setAlarm: (at: number) => Promise<void> }
}
declare const WebSocketPair: new () => { 0: CloudflareSocket; 1: CloudflareSocket }
declare const WebSocketRequestResponsePair: new (asked: string, answered: string) => object

const OPEN = 1

/**
 * All live lines of one person at Cloudflare. It sleeps while nothing happens, and is made anew when something does, so
 * it keeps nothing but what is noted on each line. It knows neither who it is for nor why it is asked to ring.
 */
export class LiveLines {
  readonly #kept: Kept
  readonly #board: Switchboard

  constructor(kept: Kept) {
    this.#kept = kept
    this.#board = createSwitchboard({
      open: () =>
        kept
          .getWebSockets()
          .filter(({ readyState }) => readyState === OPEN)
          .map(asSocket),
      now: () => Date.now(),
    })
    kept.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LIVE.ping, LIVE.pong))
  }

  async fetch({ url }: Request): Promise<Response> {
    const { pathname, searchParams: query } = new URL(url)
    if (pathname === LINE_PATHS.open) return this.#open(query)
    if (pathname === LINE_PATHS.ring) this.#board.ring()
    else if (pathname === LINE_PATHS.hangUp) this.#board.hangUp(linesIn(query))
    else return new Response(null, { status: 404 })
    return new Response(null, { status: 204 })
  }

  webSocketMessage(socket: CloudflareSocket, message: string | ArrayBuffer): void {
    this.#board.said(asSocket(socket), message)
  }

  /** The other end has gone. Ours has to say goodbye too. */
  webSocketClose(socket: CloudflareSocket): void {
    try {
      socket.close()
    } catch {
      // It has gone already.
    }
  }

  webSocketError(socket: CloudflareSocket): void {
    this.webSocketClose(socket)
  }

  async alarm(): Promise<void> {
    await this.#wakeAt(this.#board.endOld())
  }

  async #open(query: URLSearchParams): Promise<Response> {
    const { 0: theirs, 1: ours } = new WebSocketPair()
    this.#kept.acceptWebSocket(ours)
    this.#board.plug(asSocket(ours), { session: query.get('session') ?? '', endsAt: Number(query.get('endsAt')) })
    await this.#wakeAt(this.#board.endOld())
    // `webSocket` is Cloudflare's own addition.
    return new Response(null, { status: 101, webSocket: theirs } as ResponseInit)
  }

  async #wakeAt(at: number | null): Promise<void> {
    if (at !== null) await this.#kept.storage.setAlarm(at)
  }
}

const asSocket = (socket: CloudflareSocket): Socket => ({
  send: (text) => {
    socket.send(text)
  },
  close: (code) => {
    socket.close(code)
  },
  note: (what) => {
    socket.serializeAttachment(what)
  },
  noted: () => socket.deserializeAttachment(),
})
