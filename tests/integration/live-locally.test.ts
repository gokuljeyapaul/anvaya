import { LINE_CLOSED, LIVE } from '@anvaya/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { seeChanges } from '../support/calm'
import { startsLocally, watchTerminal } from '../support/local'
import type { Local } from '../support/local'
import { arjunStartsACircle, must } from '../support/people'
import { deletePost, writes } from '../support/timelines'

vi.setConfig({ testTimeout: 60_000 })

const IN_MEMORY = { DATABASE: 'memory', FILES: 'memory' }
const OURS = 'http://localhost:5173'
const start = startsLocally()

interface Phone {
  heard: unknown[]
  /** Null while it is open. */
  closed: number | null
  isOpen: boolean
  socket: WebSocket
}
const phones: Phone[] = []
/** Node's own WebSocket, which can send the headers that a browser sends by itself. */
async function connects(local: Local, cookie: string, origin = OURS): Promise<Phone> {
  const url = `${local.url().replace(/^http/, 'ws')}/v1${LIVE.path}`
  const socket = new WebSocket(url, { headers: { cookie, origin } } as unknown as string[])
  const phone: Phone = { heard: [], closed: null, isOpen: false, socket }
  phones.push(phone)
  await new Promise<void>((resolve) => {
    socket.addEventListener('open', () => {
      phone.isOpen = true
      resolve()
    })
    socket.addEventListener('message', ({ data }) => phone.heard.push(data))
    socket.addEventListener('close', ({ code }) => {
      phone.isOpen = false
      phone.closed = code
      resolve()
    })
    socket.addEventListener('error', () => {
      resolve()
    })
  })
  return phone
}

beforeEach(() => {
  watchTerminal()
})
afterEach(() => {
  for (const { socket } of phones.splice(0)) socket.close()
})

describe('a live line on this machine, over a real connection', () => {
  it('is told within two seconds, answers a ping, and closes with the session', async () => {
    const local = await start(IN_MEMORY)
    const { arjun, circle } = await arjunStartsACircle(local)
    const phone = await connects(local, local.cookiesOf(arjun))
    expect(phone.isOpen).toBe(true)
    phone.socket.send(LIVE.ping)
    await vi.waitFor(() => {
      expect(phone.heard).toEqual([LIVE.pong])
    })
    // Another phone of the same person has it too, so their own screens hear of what they do.
    const postId = await writes(arjun, 'News', [circle])
    must(await deletePost(arjun, postId))
    await vi.waitFor(() => {
      expect(phone.heard).toContain(LIVE.ring)
    }, 2000)
    expect(new Set(phone.heard)).toEqual(new Set([LIVE.pong, LIVE.ring]))
    must(await arjun('signOut', {}))
    await vi.waitFor(() => {
      expect(phone.closed).toBe(LINE_CLOSED.signedOut)
    })
  })

  it('is refused to a stranger, and to another website that uses somebody’s cookie', async () => {
    const local = await start(IN_MEMORY)
    const { arjun } = await arjunStartsACircle(local)
    const cookie = local.cookiesOf(arjun)
    expect((await connects(local, cookie)).isOpen).toBe(true)
    expect((await connects(local, '')).isOpen).toBe(false)
    expect((await connects(local, cookie, 'https://example.com')).isOpen).toBe(false)
  })

  it('isn’t there with LIVE=off, and then screens ask often', async () => {
    const local = await start({ ...IN_MEMORY, LIVE: 'off' })
    const { arjun } = await arjunStartsACircle(local)
    expect((await connects(local, local.cookiesOf(arjun))).isOpen).toBe(false)
    expect(must(await seeChanges(arjun))).toMatchObject({ live: false, askAgainInSeconds: 5 })
  })

  it('refuses to start with any other word for LIVE', async () => {
    await expect(start({ ...IN_MEMORY, LIVE: 'of' })).rejects.toThrow('LIVE')
  })
})
