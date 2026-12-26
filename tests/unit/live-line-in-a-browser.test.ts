import { LINE_CLOSED, LIVE } from '@anvaya/shared'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { connectLine } from '../../web/src/changes/live-line'

type Listener = (event: { data?: string; code?: number }) => void

/** One WebSocket as a browser has it, only made up. */
function aLine() {
  const listeners = new Map<string, Listener>()
  const line = {
    sent: [] as string[],
    isClosed: false,
    did: [] as string[],
    says: (kind: string, event: { data?: string; code?: number } = {}) => listeners.get(kind)?.(event),
  }
  const socket = {
    send: (text: string) => line.sent.push(text),
    close: () => {
      line.isClosed = true
    },
    addEventListener: (kind: string, listener: Listener) => listeners.set(kind, listener),
  }
  const hangUp = connectLine(
    {
      opened: () => line.did.push('opened'),
      rang: () => line.did.push('rang'),
      answered: () => line.did.push('answered'),
      closed: (code) => line.did.push(`closed ${String(code)}`),
    },
    () => socket as unknown as WebSocket,
  )
  return { ...line, hangUp, line }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

it('tells of a ring, and that the line still answers', () => {
  const { says, line } = aLine()
  says('open')
  vi.advanceTimersByTime(20_000)
  expect(line.sent).toEqual([LIVE.ping])
  says('message', { data: LIVE.pong })
  vi.advanceTimersByTime(15_000)
  says('message', { data: LIVE.ring })
  expect(line.did).toEqual(['opened', 'answered', 'rang'])
  expect(line.isClosed).toBe(false)
})

it('gives up a line that answers no more, once, without waiting for the browser to notice', () => {
  const { says, line } = aLine()
  says('open')
  vi.advanceTimersByTime(30_000)
  expect(line.did).toEqual(['opened', 'closed 1006'])
  expect(line.isClosed).toBe(true)
  says('close', { code: 1006 })
  vi.advanceTimersByTime(60_000)
  expect(line.did).toHaveLength(2)
  expect(line.sent).toHaveLength(1)
})

it('passes on why it was closed, and says nothing after it was closed from here', () => {
  const ended = aLine()
  ended.says('open')
  ended.says('close', { code: LINE_CLOSED.signedOut })
  expect(ended.line.did).toEqual(['opened', `closed ${String(LINE_CLOSED.signedOut)}`])

  const left = aLine()
  left.says('open')
  left.hangUp()
  left.says('message', { data: LIVE.ring })
  left.says('close', { code: 1005 })
  expect(left.line.did).toEqual(['opened'])
  expect(left.line.isClosed).toBe(true)
})
