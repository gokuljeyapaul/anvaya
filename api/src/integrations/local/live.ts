import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocketServer } from 'ws'
import type { WebSocket } from 'ws'
import { LINE_CLOSED } from '@anvaya/shared'
import { createSwitchboard, MOST_BYTES } from '../live/switchboard'
import type { Noted, Socket } from '../live/switchboard'
import type { LivePort } from '../live-port'

/** A connection that a browser wants to turn into a WebSocket. */
export interface Knocking {
  message: IncomingMessage
  socket: Duplex
  head: Buffer
}
export interface LocalLive extends LivePort {
  /** Before the request is asked, so that whoever lets it in finds the connection behind it. */
  expect: (request: Request, knocking: Knocking) => void
  close: () => void
}

/** Bigger ones never reach us whole. A little more than what is cut off anyway, so that is what the screen hears. */
const MOST_READ = 10 * MOST_BYTES
const LOOK_EVERY_MS = 10_000

/** The live lines on this machine, all in one process. */
export function createLocalLive(): LocalLive {
  const server = new WebSocketServer({ noServer: true, maxPayload: MOST_READ })
  const knocks = new WeakMap<Request, Knocking>()
  const people = new Map<string, Map<WebSocket, Socket>>()
  const boardOf = (name: string) =>
    createSwitchboard({ open: () => [...(people.get(name)?.values() ?? [])], now: () => Date.now() })

  const timer = setInterval(() => {
    for (const name of people.keys()) boardOf(name).endOld()
  }, LOOK_EVERY_MS)
  timer.unref()

  function forget(name: string, line: WebSocket): void {
    const lines = people.get(name)
    lines?.delete(line)
    if (lines?.size === 0) people.delete(name)
  }

  return {
    expect: (request, knocking) => void knocks.set(request, knocking),

    ring(names) {
      for (const name of names) boardOf(name).ring()
      return Promise.resolve([])
    },
    hangUp(name, which) {
      boardOf(name).hangUp(which)
      return Promise.resolve()
    },
    accept(request, { name, ...line }) {
      const knocking = knocks.get(request)
      if (!knocking) return Promise.reject(new Error('Nobody is waiting behind this request'))
      return new Promise((resolve) => {
        server.handleUpgrade(knocking.message, knocking.socket, knocking.head, (opened) => {
          const socket = asSocket(opened, () => {
            forget(name, opened)
          })
          people.set(name, (people.get(name) ?? new Map<WebSocket, Socket>()).set(opened, socket))
          opened.on('message', (data: Buffer, isBinary) => {
            boardOf(name).said(socket, isBinary ? Uint8Array.from(data).buffer : data.toString())
          })
          opened.on('close', () => {
            forget(name, opened)
          })
          opened.on('error', () => {
            forget(name, opened)
          })
          boardOf(name).plug(socket, line)
          // 101 can't be written into a `Response` here. Nobody reads it, because the connection isn't HTTP any more.
          resolve(new Response(null, { status: 200 }))
        })
      })
    },
    close() {
      clearInterval(timer)
      for (const lines of people.values()) for (const line of lines.keys()) line.close(LINE_CLOSED.again)
      server.close()
    },
  }
}

/** The note stays in memory, with everything else on this machine. */
function asSocket(line: WebSocket, gone: () => void): Socket {
  let kept: Noted | null = null
  return {
    send: (text) => {
      line.send(text)
    },
    close: (code) => {
      line.close(code)
      gone()
    },
    note: (what) => {
      kept = what
    },
    noted: () => kept,
  }
}
